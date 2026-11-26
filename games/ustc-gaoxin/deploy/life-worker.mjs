import { DurableObject } from 'cloudflare:workers'
import { LIFE_LAYOUT, LIFE_VERSION, STEP_MS, GAME_MINUTE_MS } from '../life/content.ts'
import { ROOM_PATTERN } from '../life/protocol.ts'
import { LifeRoom } from '../life/room.ts'

const json = (body,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
const loopback = url => ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
const testMode = (env,url) => env.LIFE_LOCAL_TEST==='1' && loopback(url)
const randomRoom = () => crypto.randomUUID().replaceAll('-','')

export default {
  async fetch(request,env) {
    const url = new URL(request.url)
    const name = url.searchParams.get('room')??''
    if (url.pathname==='/life/health') return json({version:LIFE_VERSION,capacity:100})
    if (url.pathname==='/life/create') {
      if (request.method!=='POST'||request.headers.get('Origin')!==url.origin) return json({reason:'origin'},403)
      const room=randomRoom()
      const result=await env.CAMPUSES.get(env.CAMPUSES.idFromName(room)).fetch(request)
      return result.ok ? json({room},201) : result
    }
    if(url.pathname==='/life/socket') {
      if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({reason:'websocket'},426)
      if(request.headers.get('Origin')!==url.origin)return json({reason:'origin'},403)
      if(!ROOM_PATTERN.test(name))return json({reason:'room'},404)
      return env.CAMPUSES.get(env.CAMPUSES.idFromName(name)).fetch(request)
    }
    if(url.pathname==='/life/test-metrics'){
      if(!testMode(env,url)||!ROOM_PATTERN.test(name))return json({reason:'unavailable'},404)
      return env.CAMPUSES.get(env.CAMPUSES.idFromName(name)).fetch(request)
    }
    if(url.pathname==='/'||url.pathname==='/life'){
      url.pathname='/life.html'
      return Response.redirect(url,302)
    }
    const response=await env.ASSETS.fetch(request)
    const headers=new Headers(response.headers)
    headers.set('Referrer-Policy','no-referrer')
    headers.set('X-Content-Type-Options','nosniff')
    headers.set('Content-Security-Policy',"script-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'")
    return new Response(response.body,{status:response.status,headers})
  },
}

export class CampusLife extends DurableObject {
  #room
  #timer
  #durations = []
  #ticks = 0
  #test = false

  constructor(ctx, env) {
    super(ctx, env)
    this.sql=ctx.storage.sql
    this.now=()=>Date.now()+((this.#test&&Number(env.LIFE_TEST_OFFSET_MS))||0)
    this.sql.exec('CREATE TABLE IF NOT EXISTS metadata (name TEXT PRIMARY KEY, value INTEGER NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS profiles (id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS teams (id INTEGER PRIMARY KEY, data TEXT NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS results (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
  }

  #load() {
    if(this.#room)return this.#room
    const epoch=this.sql.exec("SELECT value FROM metadata WHERE name='epoch'").toArray()[0]?.value
    const layout=this.sql.exec("SELECT value FROM metadata WHERE name='layout'").toArray()[0]?.value
    if(epoch===undefined||layout!==LIFE_LAYOUT)return
    const read=table=>this.sql.exec('SELECT data FROM '+table).toArray().map(row=>JSON.parse(row.data))
    const reports=this.sql.exec('SELECT data FROM results ORDER BY rowid DESC LIMIT 36').toArray().map(row=>JSON.parse(row.data))
    this.#room=new LifeRoom({epoch,people:read('profiles'),teams:read('teams'),reports},{
      save: change => this.ctx.storage.transactionSync(()=>{
        for(const p of change.people??[])this.sql.exec('INSERT OR REPLACE INTO profiles VALUES (?,?)',p.id,JSON.stringify(p))
        for(const t of change.teams??[])this.sql.exec('INSERT OR REPLACE INTO teams VALUES (?,?)',t.id,JSON.stringify(t))
        if(change.report)this.sql.exec('INSERT OR IGNORE INTO results VALUES (?,?)',change.report.id,JSON.stringify(change.report))
      }),
    }, this.now)
    return this.#room
  }

  fetch(request){
    const url = new URL(request.url)
    this.#test=testMode(this.env,url)
    if(url.pathname==='/life/create'&&request.method==='POST'){
      this.ctx.storage.transactionSync(()=>{
        this.sql.exec("INSERT OR IGNORE INTO metadata VALUES ('epoch',?)",this.now()-740*GAME_MINUTE_MS)
        this.sql.exec("INSERT OR IGNORE INTO metadata VALUES ('layout',?)",LIFE_LAYOUT)
      })
      return json({created:true},201)
    }
    const room=this.#load()
    if(!room)return json({reason:'room'},404)
    if(url.pathname==='/life/test-metrics'&&this.#test){
      const ordered=[...this.#durations].sort((a,b)=>a-b)
      return json({online:room.online,ticks:this.#ticks,sampled:ordered.length,p95:ordered[Math.ceil(ordered.length*.95)-1]??0,epoch:room.epoch})
    }
    if(url.pathname!=='/life/socket')return json({reason:'unavailable'},404)
    const [client,server]=Object.values(new WebSocketPair())
    server.accept()
    server.addEventListener('message',event=>{void room.receive(server,event.data).catch(()=>server.close(1011,'room error'))})
    server.addEventListener('close',event=>{
      room.detach(server)
      // The configured compatibility date requires a reciprocal Close frame.
      if (server.readyState===WebSocket.CLOSING) {
        if (event.code===1000) server.close(1000)
        else server.close()
      }
    })
    server.addEventListener('error',()=>room.detach(server))
    room.accept(server)
    if(!this.#timer)this.#timer=setInterval(()=>{
      const start=performance.now()
      room.tick()
      if(this.#test){
        const d=performance.now()-start
        if(this.#durations.length<2400)this.#durations.push(d)
        else this.#durations[this.#ticks%2400]=d
        this.#ticks++
      }
      if(room.mayStopTick()){
        clearInterval(this.#timer)
        this.#timer=undefined
      }
    },STEP_MS)
    return new Response(null,{status:101,webSocket:client})
  }
}
