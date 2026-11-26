import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import WebSocket from 'ws'
import { CAPACITY, doors, insideDoor, LIFE_VERSION } from '../life/content.ts'
import { readFrame } from '../life/protocol.ts'
import { interactionReach } from '../life/geometry.ts'
import { bearing, gap, route } from './life-path.mjs'

const origin = new URL(process.env.LIFE_URL ?? 'http://127.0.0.1:4181')
assert.equal(origin.hostname,'127.0.0.1','Run this load test on a dedicated loopback worker')
const minutes = Number(process.env.LIFE_BENCH_MINUTES ?? 60)
assert(Number.isFinite(minutes) && minutes>0)
const duration = minutes*60_000
const stride = Number(process.env.LIFE_BENCH_RAMP_SECONDS ?? 12)*1000
const out = await fetch(new URL('/life/create',origin),{method:'POST',headers:{Origin:origin.origin}})
assert.equal(out.status,201)
const {room} = await out.json()
const invite = new URL('/life.html?room='+room+'&lang=en',origin).href
const address = new URL('/life/socket?room='+room,origin)
address.protocol='ws:'
const metrics = () => fetch(new URL('/life/test-metrics?room='+room,origin)).then(r=>r.json())
const p95 = values => [...values].sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*.95)-1)]
const clients = []
const humans = []
const report = data => console.log(JSON.stringify({at:new Date().toISOString(),...data}))
const botStats = {joins:0,disconnects:0,rejoins:0,unexpected:0}
let maximum = 0, dense = 0, spread = 0, reunited = 0, fullWindows = 0, sampling = false
let playerSeconds = 0
let pulse
let story = 0
let worstTickP95=0
const start = Date.now()
let phaseStarted = start
const frameP95s = []

class Player {
  constructor(index) {
    this.index=index
    this.seq=0
    this.op=0
    this.tally=0
    this.lastScene=''
    this.bytes=0
    this.total=0
    this.expected=new WeakSet()
  }
  join() {
    return new Promise((resolve,reject)=>{
      const ws=new WebSocket(address,{origin:origin.origin,perMessageDeflate:false})
      this.ws=ws
      this.seq=0
      const timeout=setTimeout(()=>reject(new Error('Join timed out at client '+this.index)),7000)
      ws.on('error',reject)
      ws.on('open',()=>this.send({type:'join',version:LIFE_VERSION,name:'Student '+String(this.index).padStart(3,'0'),resume:this.token}))
      ws.on('close',()=>{
        clearTimeout(timeout)
        if (!this.expected.has(ws)) botStats.unexpected++
        if (this.ws === ws) this.pose=undefined
      })
      ws.on('message',(buffer,binary)=>{
        this.bytes+=buffer.length
        if (sampling) this.total+=buffer.length
        if (binary) {
          const next=readFrame(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength))
          if (next) this.pose={...next.actors[0],scene:next.scene}
          return
        }
        const m=JSON.parse(buffer.toString())
        if (m.type==='joined') {
          clearTimeout(timeout)
          assert(this.id===undefined || this.id===m.id,'Rejoin returned a different profile')
          if (this.token) botStats.rejoins++
          this.id=m.id;this.token=m.resume;botStats.joins++
          resolve()
        }
        if (m.type==='error') { clearTimeout(timeout); reject(new Error('Join rejected: '+m.reason)) }
        if (m.type==='profile') this.op=Math.max(this.op,m.profile.lastOp)
      })
    })
  }
  send(m) {
    if (this.ws?.readyState===WebSocket.OPEN) this.ws.send(JSON.stringify(m))
  }
  stop() {
    const ws=this.ws
    if (ws?.readyState!==WebSocket.OPEN) return
    this.expected.add(ws)
    botStats.disconnects++
    const closed=new Promise(resolve=>ws.once('close',resolve))
    ws.close(1000)
    return closed
  }
  move(now,targetPhase) {
    const p=this.pose
    if (!p) return
    const group=this.index%4
    const indoor=targetPhase!==2 ? 'dorm' : group===0 ? 'dorm' : group===1 || group===2 ? 'canteen' : 'campus'
    if (p.scene!==this.lastScene || this.aim!==indoor) {
      this.lastScene=p.scene;this.aim=indoor;this.step=0;this.way=undefined
    }
    const goal = p.scene!=='campus' && p.scene!==indoor ? {...insideDoor,scene:p.scene,door:'exit'} :
      p.scene==='campus' && indoor!=='campus' ? {...doors[indoor],door:indoor} : undefined
    let to
    if (goal) {
      if (gap(p,this.progress ?? p)>.29 || !this.progress) {
        this.progress={...p};this.progressAt=now
      } else if (now-this.progressAt>1750) {
        this.way=undefined;this.step=0;this.progressAt=now
      }
      const reach=interactionReach(p.scene)-.25
      this.way??=route(p,goal,reach)
      while (this.step<this.way.length && gap(p,this.way[this.step])<.65) this.step++
      to=this.way[this.step]??goal
      if (gap(p,goal)<reach+.1 && this.step>=this.way.length && now-(this.actionAt??0)>1350) {
        this.actionAt=now
        this.send({type:'act',op:++this.op,action:{kind:'door',at:goal.door}})
      }
    } else {
      const inside=p.scene!=='campus'
      const theta=this.index*.66+now/3000
      to=inside?{x:Math.sin(theta)*2.3,y:-3.7+Math.cos(theta)*1.9} :
        {x:24.3+Math.sin(theta)*.71,y:-74.3+Math.cos(theta)*.51}
    }
    const yaw=bearing(p,to)
    const step = Math.min(.72, .63*gap(p,to))
    this.send({type:'move',seq:++this.seq,input:{forward:Math.cos(yaw)*step,side:-Math.sin(yaw)*step,yaw}})
  }
}

async function visit(browser,name) {
  const ctx = await browser.newContext({viewport:{width:1920,height:1080}, reducedMotion:'reduce'})
  const page = await ctx.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
    const frames=[]
    let last=performance.now()
    window.frameCheck=()=>frames.splice(0)
    const collect=n=>{if(n-last<2000)frames.push(n-last);last=n;requestAnimationFrame(collect)}
    requestAnimationFrame(collect)
  })
  await page.goto(invite)
  await page.locator('#name').fill(name)
  await page.locator('#enter').click()
  await page.waitForFunction(()=>document.body.dataset.scene==='dorm',{},{timeout:15_000})
  humans.push({page,errors})
  return page
}

const browser = await chromium.launch({channel:'chrome',args:[
  '--disable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding',
]})
try {
  const a = await visit(browser,'Bench A')
  report({event:'ramp',expected:1,...await metrics()})
  await visit(browser,'Bench B')
  const count = n=>a.waitForFunction(n=>Number(document.body.dataset.online)===n,n,{timeout:12_000})
  const joined=async size=>{
    while (clients.length<size-2) {
      const batch=Array.from({length:Math.min(12,size-2-clients.length)},(_,i)=>new Player(clients.length+i+3))
      clients.push(...batch)
      await Promise.all(batch.map(client=>client.join()))
    }
    await count(size)
    maximum=Math.max(maximum,size)
    report({event:'ramp',online:size,...await metrics()})
  }
  pulse=setInterval(()=>{
    const now=Date.now()
    for(const b of clients) b.move(now,story)
  },222)
  for (const n of [6,20,50,CAPACITY]) {await joined(n); await wait(stride)}
  const overflow = new Player(101)
  const rejected=overflow.join()
  overflow.expected.add(overflow.ws)
  await assert.rejects(rejected,/full/)
  const wall = Date.now()
  phaseStarted=wall
  sampling=true
  for (const h of humans) await h.page.evaluate(()=>window.frameCheck())
  let rejoining=false
  let last=wall
  let reportAt=wall
  while (Date.now()-wall<duration) {
    await wait(Math.min(1000,Math.max(100,duration-(Date.now()-wall))))
    const now=Date.now(), portion=(now-wall)/duration
    if (portion>.3 && story===0) {story=2;phaseStarted=now;report({event:'disperse'})}
    if (portion>.64 && story===2) {story=3;phaseStarted=now;report({event:'regroup'})}
    if (portion>.83 && !rejoining) {
      rejoining=true
      const cohort=clients.filter(c=>c.index%4===0)
      const disconnectAt=Date.now()
      const codes=await Promise.race([Promise.all(cohort.map(c=>c.stop())),wait(2500)])
      assert(codes?.every(code=>code===1000),'Expected all deliberate disconnects to complete the Close handshake')
      await Promise.all(cohort.map(c=>c.join()))
      await count(CAPACITY)
      report({event:'reconnected',count:cohort.length,waveMs:Date.now()-disconnectAt})
      last=Date.now()
    }
    const groups={}
    for (const bot of clients) if (bot.pose) groups[bot.pose.scene]=(groups[bot.pose.scene]??0)+1
    const online=Object.values(groups).reduce((n,count)=>n+count,0)+2
    if (online===CAPACITY) {
      fullWindows++
      if (story===0 && groups.dorm===98) dense++
      if (story===2 && Object.values(groups).filter(n=>n>=7).length>=3) spread++
      if (story===3 && groups.dorm===98) reunited++
    }
    playerSeconds += Math.max(0,now-last)*online/1000
    last=now
    if (now-reportAt>=Math.min(60_000,duration/4)) {
      const bytes = clients.reduce((n,b)=>n+b.total,0)
      const frames=await Promise.all(humans.map(h=>h.page.evaluate(()=>window.frameCheck())))
      const windows=frames.map(values=>({frames:values.length,p95:p95(values)}))
      const service=await metrics()
      worstTickP95=Math.max(worstTickP95,service.p95)
      assert(windows.every(w=>w.frames>0),'A Chrome client stopped presenting frames')
      report({event:'soak',seconds:Math.round((now-wall)/1000),sceneCounts:groups,windows,
        downstreamBytesPerSecond:Math.round(bytes/(playerSeconds*.98)),service})
      frameP95s.push(...windows.map(h=>h.p95).filter(Number.isFinite))
      await Promise.all(humans.map(async (h,i)=>{
        const toward=i?'a':'d', away=i?'d':'a'
        for (const key of [toward,'w',away,'s']) {
          await h.page.keyboard.press(key,{delay:260})
          await wait(50)
        }
      }))
      reportAt=now
      if (now-phaseStarted>60_000) assert(online>=98,'Unexpected loss of concurrent seats')
    }
  }
  const service=await metrics()
  worstTickP95=Math.max(worstTickP95,service.p95)
  const downlink=clients.reduce((n,b)=>n+b.total,0)/(playerSeconds*.98)
  report({event:'complete',soakSeconds:Math.round((Date.now()-wall)/1000), startupSeconds:Math.round((wall-start)/1000),
    maximum,fullWindows,dense,spread,reunited,downlink:Math.round(downlink), worstWindowFrameP95:Math.max(...frameP95s),worstTickP95,
    errors:humans.flatMap(h=>h.errors),...botStats,service})
  assert.equal(maximum,100)
  assert(dense>0 && spread>0 && reunited>0,'Expected clustered, distributed, and regrouped full-capacity traffic')
  assert.equal(service.online,100)
  assert.equal(botStats.unexpected,0)
  assert(botStats.rejoins>=20,'Expected a wave of recovered profiles')
  assert(humans.every(h=>h.errors.length===0))
  assert(downlink<=16_000,'Downlink exceeds 16 KB/s/player')
  assert(service.sampled>0 && worstTickP95<=20,'Worker tick p95 exceeds 20 ms')
  assert(frameP95s.length && Math.max(...frameP95s)<=20,'Chrome frame-time p95 exceeds 20 ms')
} finally {
  sampling=false
  clearInterval(pulse)
  await Promise.race([Promise.all(clients.map(c=>c.stop())),wait(2500)])
  await browser.close()
}
