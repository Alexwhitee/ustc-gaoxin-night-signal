import { describe, expect, test } from 'vitest'
import { CAPACITY, GAME_MINUTE_MS, LIFE_VERSION, RESUME_MS, doors, events, isOpen, runRoute, spawn, stations, timeOf } from '../life/content.ts'
import { canWalk, move, reachable, residentPose } from '../life/geometry.ts'
import { readFrame, type Action, type Person } from '../life/protocol.ts'
import { LifeRoom, type Change, type Checkpoint, type Wire } from '../life/room.ts'
import { applyAction, compare, decodeAction, newProfile, newTeam, recommendations, type Profile, type Report, type RuleBook, type Team } from '../life/rules.ts'

const minute = (n: number) => n*GAME_MINUTE_MS
const epoch = 100_000
const time = (n: number) => epoch+minute(n)
const home = {scene:'dorm',x:3.7,y:1.4,yaw:0} as const

function garden() {
  const db: RuleBook = {people:new Map<number,Profile>(),teams:new Map<number,Team>(),reports:[]}
  const people = db.people as Map<number,Profile>, teams = db.teams as Map<number,Team>, reports = db.reports as Report[]
  function enroll(id: number,name: string) {
    people.set(id,newProfile(id,name,'hashed-'+id))
    teams.set(id,newTeam(id))
  }
  const action = (id: number, a: Action, n: number, spot?: typeof home | Profile['pose']) => {
    const prev = people.get(id)!
    const result = applyAction(db,spot ? {...prev,pose:spot} : prev,a,prev.lastOp+1,epoch,time(n))
    people.set(id,result.profile)
    for (const t of result.teams) teams.set(t.id,t)
    if (result.report) reports.unshift(result.report)
    return result
  }
  return {enroll,action,people,teams,reports}
}

class TestWire implements Wire {
  readyState=1
  messages: Record<string,unknown>[]=[]
  frames: ReturnType<typeof readFrame>[]=[]
  closed=0
  send(data: string | ArrayBuffer) {
    if (typeof data==='string') this.messages.push(JSON.parse(data))
    else this.frames.push(readFrame(data))
  }
  close(code?:number) {this.readyState=3;this.closed=code??1000}
  last<K>(type:string): K {
    return [...this.messages].reverse().find(x=>x.type===type) as K
  }
}
function network() {
  let now=time(740), fail=false
  const saved: Checkpoint = {epoch,people:[],teams:[],reports:[]}
  const store = {save(change:Change) {
    if (fail) throw new Error('storage unavailable')
    for (const p of change.people??[]) saved.people=[...saved.people.filter(other=>other.id!==p.id),structuredClone(p)]
    for (const t of change.teams??[]) saved.teams=[...saved.teams.filter(other=>other.id!==t.id),structuredClone(t)]
    if (change.report) saved.reports.unshift(structuredClone(change.report))
  }}
  let world=new LifeRoom(structuredClone(saved),store,()=>now)
  const request=(client: TestWire,message:object)=>world.receive(client,JSON.stringify(message))
  async function join(name: string,resume?:string) {
    const client=new TestWire()
    world.accept(client)
    await request(client,{type:'join',version:LIFE_VERSION,name,resume})
    return client
  }
  return {
    saved,request,join,get world(){return world},
    jump(ms: number) {now+=ms},
    rebuild() {world=new LifeRoom(structuredClone(saved),store,()=>now)},
    failed(value: boolean) {fail=value},
    step(n: number) {for(let i=0;i<n;i++){now+=50;world.tick()}},
  }
}

describe('campus life rules', () => {
  test('clock preserves days, schedules and names while the campus is offline', () => {
    const first=timeOf(epoch,time(740))
    const next=timeOf(epoch,time(740+1440*7))
    expect(first).toEqual({total:740,day:1,minute:740})
    expect(next).toEqual({total:10_820,day:8,minute:740})
    expect(isOpen('dining',next)).toBe(true)
    expect(isOpen('methods',timeOf(epoch,time(605)))).toBe(true)
    expect(events.find(e=>e.id==='run')?.at[0]).toBe(20*60+30)
  })

  test('walks at the active scene speed and checks the real approach to furniture and doors', () => {
    const p={...spawn,x:-2}
    for (let i=0;i<20;i++) move(p,{yaw:0,forward:1,side:0},.05)
    expect(p.y).toBeCloseTo(-1.1)
    expect(reachable(home,stations.dormDesk)).toBe(true)
    expect(reachable({...stations.bunk,x:-6.6},stations.bunk)).toBe(false)
    for (const d of Object.values(doors)) expect(canWalk('campus',d.x,d.y)).toBe(true)
    for (const p of runRoute) expect(canWalk(p.scene,p.x,p.y)).toBe(true)
  })

  test('studies, eats with scheduled neighbors, and keeps the relationship on another day', () => {
    const d = garden()
    d.enroll(1,'A')
    const act=(a:Action,n:number,p:Profile['pose'])=>d.action(1,a,n,p)
    const at=(id:keyof typeof stations)=>({...stations[id],yaw:0})
    expect(act({kind:'learn',pair:1,at:'classroom'},580,at('classroom')).code).toBe('closed')
    expect(act({kind:'learn',pair:0,at:'classroom'},605,at('classroom')).code).toBe('badPair')
    expect(act({kind:'learn',pair:1,at:'classroom'},605,at('classroom')).code).toBe('learned')
    expect(act({kind:'meal',choice:'tray'},640,at('counter')).code).toBe('closed')
    expect(act({kind:'meal',choice:'tray'},720,at('counter')).code).toBe('tray')
    const lunch=act({kind:'eat',at:'windowTable'},722,at('windowTable'))
    expect(lunch.code).toBe('eat')
    expect(lunch.profile.fullness).toBe(99)
    expect(Object.values(lunch.profile.memories).some(m=>m.visits===1)).toBe(true)
    const neighbour = residentPose(0,timeOf(epoch,time(2162)),time(2162),{})
    const following=act({kind:'meet',npc:0},2162,neighbour)
    expect(Object.values(following.profile.memories).some(m=>m.visits===2)).toBe(true)
  })

  test('single player uses a study partner, chooses evidence, then publishes a lasting campus result', () => {
    const d=garden()
    d.enroll(1,'A')
    const act=(a:Action,n:number,p=home as Profile['pose'])=>d.action(1,a,n,p)
    const sunny={...stations.sunny,yaw:0}
    expect(act({kind:'borrow',subject:'shade'},717).code).toBe('gear')
    expect(act({kind:'sample',at:'sunny',partner:true},718,sunny).code).toBe('partner')
    expect(act({kind:'learn',at:'dormDesk',pair:1},720).code).toBe('learned')
    expect(act({kind:'sample',at:'sunny'},750,sunny).code).toBe('sampled')
    expect(act({kind:'sample',at:'sunny',partner:true},751,sunny).code).toBe('sampled')
    expect(act({kind:'sample',at:'sunny'},753,sunny).code).toBe('sampled')
    expect(act({kind:'sample',at:'sunny',partner:true},754,sunny).code).toBe('sampled')
    const sample=d.teams.get(1)!.projects.shade!.samples
    expect(sample.filter(s=>s.assistant===6)).toHaveLength(2)
    const ids=sample.map(s=>s.id)
    const result=compare(sample,ids)!
    expect(result.answer).toBe(1)
    expect(compare(sample,[ids[0],ids[1],ids[0],ids[3]])).toBeUndefined()
    expect(act({kind:'review',at:'dormDesk',pairs:ids,answer:0},770).code).toBe('wrongAnswer')
    expect(act({kind:'review',at:'dormDesk',pairs:ids,answer:1},771).code).toBe('reviewed')
    const presentation={...stations.panel,yaw:0}
    expect(act({kind:'publish'},1180,presentation).report).toMatchObject({subject:'shade',authors:['A'],answer:1})
    expect(act({kind:'publish'},1181,presentation).code).toBe('already')
    expect(recommendations(d.reports)).toEqual({shade:1,quiet:undefined})
  })

  test('different members advance an asynchronous group study without requiring both to be online', () => {
    const d=garden()
    d.enroll(1,'A');d.enroll(2,'B')
    expect(d.action(1,{kind:'invite',member:2},740).code).toBe('invited')
    expect(d.action(2,{kind:'accept',member:1},741).profile.team).toBe(1)
    for(const id of [1,2]) expect(d.action(id,{kind:'borrow',subject:'quiet'},750,home).code).toBe('gear')
    for(const [id,base] of [[1,752],[2,2190]]) {
      for(const [at, delta] of [['common',0],['quiet',11]] as const) {
        const p = {...stations[at],x:4.2,yaw:-Math.PI/2}
        expect(d.action(id,{kind:'sample',at},base+delta,p).code).toBe('sampled')
      }
    }
    const entries=d.teams.get(1)!.projects.quiet!.samples
    const ids=entries.map(s=>s.id)
    expect(entries.map(s=>s.by)).toEqual(['A','A','B','B'])
    expect(compare(entries,[ids[0],ids[3],ids[2],ids[1]])).toBeUndefined()
    expect(d.action(2,{kind:'review',at:'dormDesk',pairs:ids,answer:1},2210,home).code).toBe('reviewed')
    expect(d.action(1,{kind:'publish'},2220,{...stations.panel,yaw:0}).report?.authors).toEqual(['A','B'])
    expect(residentPose(0,timeOf(epoch,time(740+100)),time(840),recommendations(d.reports)).scene).toBe('library')
    expect(decodeAction({kind:'sample',at:'toString'})).toBeUndefined()
  })

  test('classifies the exact half-unit boundary by the measured averages', () => {
    const values=[18.6,18.9,18.8,19.5]
    const readings=values.map((value,i)=>({id:String(i),by:'A',side:i%2 as 0|1,minute:741+i,value}))
    expect(compare(readings,readings.map(s=>s.id))).toMatchObject({answer:0,values:[18.7,19.2]})
  })

  test('fills a study with a matching second side and preserves the reviewed readings at capacity', () => {
    const d=garden()
    d.enroll(1,'A')
    expect(d.action(1,{kind:'borrow',subject:'shade'},748,home).code).toBe('gear')
    const seeded=d.teams.get(1)!.projects.shade!
    seeded.samples=Array.from({length:40},(_,i)=>({id:'2-'+i,by:'Partner',side:0,minute:650+i,value:28.7}))
    for (const [at,n] of [['sunny',751],['shade',752],['sunny',755],['shade',756]] as const) {
      expect(d.action(1,{kind:'sample',at},n,{...stations[at],yaw:0}).code).toBe('sampled')
    }
    const saved=d.teams.get(1)!.projects.shade!.samples
    expect(saved).toHaveLength(40)
    const ids=saved.filter(s=>s.by==='A').map(s=>s.id)
    expect(compare(saved,ids)).toMatchObject({answer:1})
    expect(d.action(1,{kind:'review',at:'dormDesk',pairs:ids,answer:1},757,home).code).toBe('reviewed')
    expect(d.action(1,{kind:'sample',at:'shade'},760,{...stations.shade,yaw:0}).code).toBe('sampled')
    const next=d.teams.get(1)!.projects.shade!
    expect(next.samples).toHaveLength(40)
    expect(ids.every(id=>next.samples.some(s=>s.id===id))).toBe(true)
    expect(d.action(1,{kind:'publish'},761,{...stations.panel,yaw:0}).report).toMatchObject({answer:1})
  })

  test('rejects cross-scene operations without giving any gameplay reward', () => {
    const d=garden()
    d.enroll(1,'A')
    expect(d.action(1,{kind:'meal',choice:'tray'},742).code).toBe('near')
    expect(d.action(1,{kind:'door',at:'lab'},743).profile.pose.scene).toBe('dorm')
    expect(d.action(1,{kind:'run'},744).code).toBe('near')
    expect(d.people.get(1)!.fullness).toBe(46)
  })
})

describe('one persistent campus', () => {
  test('admits a concurrent hundred, rejects the next profile, and holds a reconnect seat for 90 seconds', async () => {
    const n=network()
    const humans=await Promise.all(Array.from({length:CAPACITY},(_,i)=>n.join('Classmate '+i)))
    const occupants=humans.map(socket=>socket.last<{seat:number;id:number;resume:string}>('joined'))
    expect(new Set(occupants.map(p=>p.seat)).size).toBe(100)
    expect(n.world.online).toBe(100)
    const refused=await n.join('Overflow')
    expect(refused.last('error')).toMatchObject({reason:'full'})
    n.step(10)
    const full=humans[0].frames.find(f=>f?.full)!
    const quick=humans[0].frames.find(f=>!f?.full)!
    expect(full.actors).toHaveLength(100)
    expect(quick.actors).toHaveLength(25)
    n.world.detach(humans[0])
    n.jump(RESUME_MS-1)
    expect((await n.join('Overflow')).closed).toBe(4003)
    const again=await n.join('',occupants[0].resume)
    const prior=occupants[0], restored=again.last<typeof prior>('joined')
    expect([restored.id,restored.seat,restored.resume===prior.resume]).toEqual([prior.id,prior.seat,true])
    n.world.detach(again)
    n.jump(RESUME_MS)
    expect((await n.join('Now room')).last('joined')).toMatchObject({seat:occupants[0].seat})
    expect(n.world.online).toBe(100)
    expect(humans[1].last<{person:Person}>('presence').person.name).toBe('Now room')
  })

  test('retries the same action after failed storage and restart without spending twice or losing pose', async () => {
    const n=network()
    const person=await n.join('A')
    const {resume}=person.last<{resume:string}>('joined')
    const pose=n.saved.people[0]
    pose.pose=structuredClone(home)
    n.rebuild()
    const returned=await n.join('',resume)
    const command={type:'act',op:1,action:{kind:'meal',choice:'snack'}}
    n.failed(true)
    await n.request(returned,command)
    expect(returned.last('ack')).toMatchObject({code:'retry'})
    expect(n.saved.people[0].fullness).toBe(46)
    n.failed(false)
    n.jump(1000)
    await n.request(returned,command)
    expect(returned.last('ack')).toMatchObject({code:'snack'})
    expect(n.saved.people[0].fullness).toBe(70)
    n.world.detach(returned)
    n.step(4)
    expect(n.world.mayStopTick()).toBe(true)
    n.jump(minute(7*1440))
    n.rebuild()
    const next=await n.join('',resume)
    await n.request(next,command)
    expect(next.last('ack')).toMatchObject({code:'snack'})
    expect(next.last('profile')).toMatchObject({profile:{pose:home,lastOp:1,fullness:70}})
    expect(next.last<{profile:Record<string,unknown>}>('profile').profile).not.toHaveProperty('hash')
    n.step(2)
    expect(next.frames[0]?.time).toBeGreaterThan(7*1440)
  })
})
