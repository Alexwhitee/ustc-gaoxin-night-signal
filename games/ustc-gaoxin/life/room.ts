import {
  CAPACITY, LIFE_VERSION, NPC_FIRST, RESUME_MS, STEP_MS, residents, runRoute, scenes, timeOf,
  type CampusTime, type Scene,
} from './content.ts'
import { distance, move, residentPose, type Motion } from './geometry.ts'
import { cleanText, TOKEN_PATTERN, writeActor, type Code, type Failure, type Person, type PoseRecord } from './protocol.ts'
import { applyAction, arrived, decodeAction, finishRun, newProfile, newTeam, privateProfile, recommendations, type Profile, type Report, type Team } from './rules.ts'

type SavedProfile = Profile & { seat?: number; until?: number; attached?: boolean }
export type Checkpoint = { epoch: number; people: SavedProfile[]; teams: Team[]; reports: Report[] }
export type Change = { people?: SavedProfile[]; teams?: Team[]; report?: Report }
export interface Store {
  save(change: Change): void
}
export interface Wire {
  readyState: number
  bufferedAmount?: number
  send(data: string | ArrayBuffer): void
  close(code?: number, reason?: string): void
}
type Participant = {
  socket: Wire; seat: number; profile: SavedProfile; input: Motion; seq: number
  moveAt: number; actionAt: number; chatAt: number; moving: boolean; run?: { at: number; leg: number }
}
type Handshake = { at: number; pending: boolean }
type Located = PoseRecord & { scene: Scene }

async function digest(token: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))
  return Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
}
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')
const finite = (n: unknown): n is number => typeof n==='number'&&Number.isFinite(n)
function parseMotion(value: unknown): Motion | undefined {
  if(!value||typeof value!=='object')return
  const {forward,side,yaw}=value as Partial<Motion>
  if(!finite(forward)||!finite(side)||!finite(yaw)||Math.abs(forward)>1||Math.abs(side)>1||Math.abs(yaw)>Math.PI+.0001)return
  return {forward,side,yaw}
}
const validSeq = (n: unknown): n is number => finite(n)&&Number.isInteger(n)&&n>0&&n<=0xffffffff
const still = (yaw: number): Motion => ({yaw,forward:0,side:0})

export class LifeRoom {
  readonly epoch: number
  private people: Map<number,SavedProfile>
  private teams: Map<number,Team>
  private reports: Report[]
  private hashIndex = new Map<string,number>()
  private nextId: number
  private clients = new Map<Wire,Participant>()
  private waiting = new Map<Wire,Handshake>()
  private frame = 0
  private nextSave: number
  private quietSince: number | undefined

  constructor(checkpoint: Checkpoint, private store: Store, private now = Date.now) {
    this.epoch=checkpoint.epoch
    this.people=new Map(checkpoint.people.map(p=>[p.id,p]))
    this.teams=new Map(checkpoint.teams.map(t=>[t.id,t]))
    this.reports=checkpoint.reports
    this.nextId=checkpoint.people.reduce((max,p)=>Math.max(max,p.id+1),1)
    const nowMs=now()
    this.nextSave=nowMs+15_000
    const restored=checkpoint.people.filter(p=>p.attached).map(p=>({...p,attached:false,
      until:(p.until??0)>nowMs ? nowMs+RESUME_MS:0}))
    if(restored.length) this.commit({people:restored})
    for(const p of this.people.values()) this.hashIndex.set(p.hash,p.id)
  }
  get online() { return this.clients.size }
  get connected() { return this.clients.size+this.waiting.size }

  accept(socket: Wire) {
    if(this.connected>=CAPACITY+16){this.reject(socket,'full');return}
    this.quietSince=undefined
    this.waiting.set(socket,{at:this.now(),pending:false})
  }
  detach(socket: Wire, preserve = true) {
    this.waiting.delete(socket)
    const peer=this.clients.get(socket)
    if(!peer)return
    this.clients.delete(socket)
    if(preserve){
      const p={...peer.profile,attached:false,until:this.now()+RESUME_MS}
      try { this.commit({people:[p]}) } catch { /* The online lease was already checkpointed. */ }
      this.broadcast({type:'presence',removed:peer.seat})
    }
  }
  private send(socket: Wire, data: string | ArrayBuffer) {
    if(socket.readyState!==1)return
    if((socket.bufferedAmount??0)>96_000){socket.close(1013,'slow connection');return}
    try { socket.send(data) } catch { socket.close(1011,'stream ended') }
  }
  private tell(socket: Wire, message: object) { this.send(socket,JSON.stringify(message)) }
  private broadcast(message: object, filter?: (peer: Participant)=>boolean) {
    const data=JSON.stringify(message)
    for(const peer of this.clients.values()) if(!filter||filter(peer))this.send(peer.socket,data)
  }
  private reject(socket: Wire, reason: Failure) {
    this.waiting.delete(socket)
    this.tell(socket,{type:'error',reason})
    socket.close(reason==='full'?4003:4002,reason)
  }
  private commit(c: Change) {
    this.store.save(c)
    for(const p of c.people??[])this.people.set(p.id,p)
    for(const t of c.teams??[])this.teams.set(t.id,t)
    if(c.report)this.reports=[c.report,...this.reports].slice(0,36)
  }
  private person(p: Participant): Person {
    const {id,name,pose,team}=p.profile
    return {seat:p.seat,id,name,scene:pose.scene,team}
  }
  private showProfile(peer: Participant) {
    const p=peer.profile
    this.tell(peer.socket,{type:'profile',profile:privateProfile(p),
      team:this.teams.get(p.team),invites:[...this.teams.values()].filter(t=>t.invites.includes(p.id)).map(t=>
        ({id:t.id,name:this.people.get(t.id)?.name??'Campus team'})),
      run:peer.run})
  }
  private updatePresence(participant: Participant) {
    this.broadcast({type:'presence',person:this.person(participant)})
  }
  private async join(socket: Wire, message: Record<string,unknown>) {
    const pending=this.waiting.get(socket)
    if(!pending||pending.pending)return
    if(message.version!==LIFE_VERSION){this.reject(socket,'version');return}
    pending.pending=true
    const name=cleanText(message.name,18)
    let resume=typeof message.resume==='string'&&TOKEN_PATTERN.test(message.resume)?message.resume:''
    const supplied=resume ? await digest(resume) : ''
    if(this.waiting.get(socket)!==pending||socket.readyState!==1)return
    let profile=this.people.get(this.hashIndex.get(supplied)??0)
    let hash=supplied
    if(!profile){
      if(!name){this.reject(socket,'invalid');return}
      resume=newToken()
      hash=await digest(resume)
      if(this.waiting.get(socket)!==pending||socket.readyState!==1)return
    }
    const now=this.now()
    const previous=profile&&[...this.clients.values()].find(peer=>peer.profile.id===profile!.id)
    const used=new Set<number>()
    for(const p of this.people.values())if(p.id!==profile?.id&&p.seat&&(p.until??0)>now)used.add(p.seat)
    for(const peer of this.clients.values())if(peer!==previous)used.add(peer.seat)
    let seat=previous?.seat??(profile?.seat&&(profile.until??0)>now&&!used.has(profile.seat)?profile.seat:0)
    if(!seat)for(let i=1;i<=CAPACITY;i++)if(!used.has(i)){seat=i;break}
    if(!seat){this.reject(socket,'full');return}
    const id=profile?.id??this.nextId
    const first=!profile
    profile={...(profile??newProfile(id,name,hash)),seat,until:now+RESUME_MS,attached:true}
    const team=first?newTeam(id):undefined
    try {this.commit({people:[profile],teams:team?[team]:undefined})} catch {this.reject(socket,'unavailable');return}
    this.nextId=Math.max(this.nextId,id+1)
    this.hashIndex.set(hash,profile.id)
    if(previous){this.detach(previous.socket,false);previous.socket.close(4004,'replaced')}
    this.waiting.delete(socket)
    const peer: Participant = {socket,seat,profile,input:still(profile.pose.yaw),seq:0,moveAt:now-1000,actionAt:now-1000,chatAt:now-5000,moving:false,run:previous?.run}
    this.clients.set(socket,peer)
    this.tell(socket,{type:'joined',seat,id,resume,epoch:this.epoch,version:LIFE_VERSION,
      roster:[...this.clients.values()].map(q=>this.person(q)),reports:this.reports})
    this.showProfile(peer)
    this.updatePresence(peer)
  }

  async receive(socket: Wire, raw: unknown) {
    if(typeof raw!=='string'||raw.length>2200){socket.close(1009,'invalid message');return}
    let m:Record<string,unknown>
    try {m=JSON.parse(raw)}catch{return}
    if(!m||typeof m!=='object'||Array.isArray(m))return
    const peer=this.clients.get(socket)
    if(!peer){if(m.type==='join')await this.join(socket,m);return}
    const now=this.now()
    if(m.type==='move'){
      const input=parseMotion(m.input)
      if(!input||!validSeq(m.seq)||m.seq<=peer.seq||now-peer.moveAt<195)return
      peer.input=input;peer.seq=m.seq;peer.moveAt=now
      return
    }
    if(m.type==='chat'){
      const text=cleanText(m.text,140)
      if(!text||(m.scope!=='team'&&m.scope!=='near')||now-peer.chatAt<5000)return
      peer.chatAt=now
      this.broadcast({type:'chat',scope:m.scope,name:peer.profile.name,text},q=>
        m.scope==='team'?q.profile.team===peer.profile.team:distance(q.profile.pose,peer.profile.pose)<26)
      return
    }
    if(m.type!=='act'||!validSeq(m.op))return
    const action=decodeAction(m.action)
    if(!action)return
    const op=m.op
    const reply=(code: Code)=>this.tell(socket,{type:'ack',op,code})
    const original=peer.profile
    if(op<=original.lastOp){reply(op===original.lastOp?original.lastCode:'duplicate');this.showProfile(peer);return}
    if(now-peer.actionAt<990){reply('rate');return}
    peer.actionAt=now
    if(action.kind==='run'&&peer.run){reply('already');return}
    const answer=applyAction({people:this.people,teams:this.teams,reports:this.reports},original,action,op,this.epoch,now)
    const p=answer.profile as SavedProfile
    p.until=now+RESUME_MS
    try {this.commit({people:[p],teams:answer.teams,report:answer.report})}catch{reply('retry');return}
    peer.profile=p
    if(original.pose.scene!==p.pose.scene){
      peer.input=still(p.pose.yaw);peer.moving=false;peer.run=undefined
      this.updatePresence(peer)
    }
    if(answer.startRun)peer.run={at:now,leg:0}
    if(original.team!==p.team)this.updatePresence(peer)
    reply(answer.code)
    this.showProfile(peer)
    if(answer.teams.length){
      const affected=new Set(answer.teams.map(t=>t.id))
      for(const other of this.clients.values())if(other!==peer&&(
        affected.has(other.profile.team)||answer.teams.some(t=>t.invites.includes(other.profile.id))
      ))this.showProfile(other)
    }
    if(answer.report)this.broadcast({type:'report',report:answer.report})
  }

  private advanceRun(peer: Participant, now: number) {
    const run=peer.run
    if(!run||!arrived(peer.profile.pose,run.leg))return
    if(run.leg<runRoute.length-1){run.leg++;this.showProfile(peer);return}
    if(now-run.at<7000)return
    const p=finishRun(peer.profile,now-run.at,now,this.epoch) as SavedProfile
    try{this.commit({people:[p]})}catch{return}
    peer.profile=p;peer.run=undefined
    this.tell(peer.socket,{type:'ack',code:'runFinished'});this.showProfile(peer)
  }

  private sendFrames(t: CampusTime, full: boolean, now: number) {
    const grouped=new Map<Scene,Located[]>()
    const add=(actor: Located)=>{
      const group=grouped.get(actor.scene)
      if(group)group.push(actor)
      else grouped.set(actor.scene,[actor])
    }
    for(const peer of this.clients.values())add({seat:peer.seat,...peer.profile.pose,moving:peer.moving,detailed:false})
    const advice=recommendations(this.reports)
    for(let i=0;i<residents.length;i++){
      const pose=residentPose(i,t,now,advice)
      add({seat:NPC_FIRST+i,...pose,moving:pose.scene!=='canteen',detailed:false})
    }
    for(const peer of this.clients.values()){
      const p=peer.profile.pose, pool=grouped.get(p.scene)??[]
      const close=pool.filter(other=>other.seat!==peer.seat&&Math.hypot(other.x-p.x,other.y-p.y)<=19)
      close.sort((a,b)=>(a.x-p.x)**2+(a.y-p.y)**2-((b.x-p.x)**2+(b.y-p.y)**2))
      const active=new Set(close.slice(0,24).map(a=>a.seat))
      const visible = full?pool.filter(a=>a.seat!==peer.seat):close.slice(0,24)
      const data=new ArrayBuffer(18+visible.length*8), packet=new DataView(data)
      packet.setUint32(0,t.total,true);packet.setUint32(4,peer.seq,true)
      packet.setUint8(8,scenes.indexOf(p.scene));packet.setUint8(9,Number(full))
      writeActor(packet,10,{seat:peer.seat,...p,moving:peer.moving,detailed:true})
      visible.forEach((a,i)=>writeActor(packet,18+i*8,{...a,detailed:active.has(a.seat)}))
      this.send(peer.socket,data)
    }
  }

  tick() {
    const now=this.now()
    for(const [socket,awaiting] of this.waiting)if(now-awaiting.at>5000){this.waiting.delete(socket);socket.close(4002,'join timeout')}
    if(!this.clients.size){this.quietSince??=now;return}
    this.quietSince=undefined
    this.frame++
    for(const peer of this.clients.values()){
      const p=peer.profile.pose, x=p.x, y=p.y
      const input=now-peer.moveAt<650?peer.input:still(peer.input.yaw)
      move(p,input,STEP_MS/1000)
      peer.moving=Math.abs(x-p.x)+Math.abs(y-p.y)>.003
      if(peer.run)this.advanceRun(peer,now)
    }
    if(this.frame%2===0)this.sendFrames(timeOf(this.epoch,now),this.frame%10===0,now)
    if(now>=this.nextSave){
      this.nextSave=now+15_000
      const people=[...this.clients.values()].map(c=>({...c.profile,until:now+RESUME_MS}))
      try{
        this.commit({people})
        for(const peer of this.clients.values())peer.profile=this.people.get(peer.profile.id)!
      }catch { /* Movement and confirmed activities remain available while the next lease checkpoint retries. */ }
    }
  }

  mayStopTick() { return !this.connected && this.quietSince!==undefined && this.now()-this.quietSince>=100 }
}
