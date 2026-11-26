import {
  doors, insideDoor, isOpen, residents, runRoute, spawn, stations, timeOf, weatherOn,
  type CampusTime, type Point, type Pose, type Recommendations, type Station, type StationId, type Subject,
} from './content.ts'
import { reachable, residentPose } from './geometry.ts'
import type { Action, Code } from './protocol.ts'

export type Sample = { id: string; by: string; side: 0 | 1; minute: number; value: number; assistant?: number }
export type Analysis = { pairs: string[]; values: [number, number]; answer: number }
export type Project = { samples: Sample[]; analysis?: Analysis; published?: boolean }
export type Team = { id: number; members: number[]; invites: number[]; projects: Partial<Record<Subject, Project>> }
export type Report = { id: string; subject: Subject; day: number; authors: string[]; values: [number, number]; answer: number }
export function recommendations(reports: readonly Report[]): Recommendations {
  const shade = reports.find(r=>r.subject==='shade')?.answer
  const quiet = reports.find(r=>r.subject==='quiet')?.answer
  return {shade:shade===0||shade===1?shade:undefined,quiet:quiet===0||quiet===1?quiet:undefined}
}

export type Profile = {
  id: number; name: string; hash: string; pose: Pose; team: number
  energy: number; fullness: number; methods: boolean; hasTray: boolean; subject?: Subject
  restedAt?: number; ateAt?: number; memories: Record<string, { day: number; visits: number }>
  runs: number; personalBest?: number
  lastOp: number; lastCode: Code
}
export type RuleBook = { people: ReadonlyMap<number, Profile>; teams: ReadonlyMap<number, Team>; reports: readonly Report[] }
export type Result = { profile: Profile; code: Code; teams: Team[]; report?: Report; startRun?: boolean }
export type PrivateProfile = Omit<Profile, 'hash' | 'lastCode'>

export function newProfile(id: number, name: string, hash: string): Profile {
  return { id, name, hash, pose: {...spawn, x: ((id-1)%10-4.5)*.55, y: spawn.y+Math.floor((id-1)%100/10)*.41},
    team:id, energy:72, fullness:46, hasTray:false, methods:false, memories:{}, runs:0, lastOp:0,lastCode:'ok' }
}
export const newTeam = (id: number): Team => ({id,members:[id],invites:[],projects:{}})
export function privateProfile(p: Profile): PrivateProfile {
  const {hash:_hash,lastCode:_code,seat:_seat,until:_until,attached:_attached,...profile}=p as Profile & {seat?:number;until?:number;attached?:boolean}
  return profile
}
const cap = (n: number) => Math.min(100, Math.max(0,n))
function spend(p: Profile, energy: number, food: number) {
  p.energy=cap(p.energy-energy)
  p.fullness=cap(p.fullness-food)
}
function remember(p: Profile, key: string, day: number) {
  const previous = Object.hasOwn(p.memories,key) ? p.memories[key] : undefined
  if (previous?.day === day) return
  p.memories[key] = {day, visits: (previous?.visits ?? 0)+1}
}
const station = (id: StationId): Station => stations[id]
const matches = (key: unknown, object: object) => typeof key === 'string' && Object.hasOwn(object,key)
const subjects = {shade:true,quiet:true}
export function decodeAction(raw: unknown): Action | undefined {
  if (!raw || typeof raw !== 'object') return
  const a = raw as Record<string,unknown>
  switch (a.kind) {
    case 'door': if (a.at === 'exit' || matches(a.at,doors)) return {kind:a.kind,at:a.at as keyof typeof doors|'exit'}; break
    case 'rest': case 'publish': case 'run': return {kind:a.kind}
    case 'meal': if (a.choice === 'snack'||a.choice === 'tray') return {kind:a.kind,choice:a.choice}; break
    case 'eat': if (matches(a.at,stations)) return {kind:a.kind,at:a.at as StationId}; break
    case 'sample': if (matches(a.at,stations) && (a.partner===undefined || a.partner===true)) {
      return {kind:a.kind,at:a.at as StationId,partner:a.partner===true}
    } break
    case 'learn': if (matches(a.at,stations) && Number.isInteger(a.pair) && Number(a.pair)>=0 && Number(a.pair)<=2)
      return {kind:a.kind,at:a.at as StationId,pair:Number(a.pair)}; break
    case 'borrow': if(matches(a.subject,subjects)) return {kind:a.kind,subject:a.subject as Subject}; break
    case 'review': if (matches(a.at,stations)&&Array.isArray(a.pairs)&&a.pairs.length===4
      && a.pairs.every(s=>typeof s==='string'&&/^\d{1,9}-\d{1,10}$/.test(s))
      && Number.isInteger(a.answer)&&Number(a.answer)>=0&&Number(a.answer)<=2)
      return {kind:a.kind,at:a.at as StationId,pairs:a.pairs,answer:Number(a.answer)}; break
    case 'meet': if (Number.isInteger(a.npc)&&Number(a.npc)>=0&&Number(a.npc)<residents.length) return {kind:a.kind,npc:Number(a.npc)}; break
    case 'invite': case 'accept': if (Number.isSafeInteger(a.member)&&Number(a.member)>0) return {kind:a.kind,member:Number(a.member)}; break
  }
}

export function compare(samples: Sample[], ids: string[]): Analysis | undefined {
  if (ids.length!==4 || new Set(ids).size!==4) return
  const pair = ids.map(id=>samples.find(s=>s.id===id))
  if (!pair.every((a): a is Sample=>!!a)) return
  for(let i=0;i<4;i+=2) {
    const a=pair[i],b=pair[i+1]
    if (a.side!==0||b.side!==1||Math.floor(a.minute/1440)!==Math.floor(b.minute/1440)||Math.abs(a.minute-b.minute)>15) return
  }
  const a=Math.round(pair[0].value*10)+Math.round(pair[2].value*10)
  const b=Math.round(pair[1].value*10)+Math.round(pair[3].value*10)
  const values: [number,number] = [a/20,b/20]
  return {pairs:[...ids],values,answer:Math.abs(a-b)<10?2:a<b?0:1}
}
function reading(subject: Subject, side: 0|1, t: CampusTime, id: number) {
  const variation = ((Math.imul(t.total+id*13,7907)>>>0)%11-5)*.08
  if (subject==='quiet') {
    const busy = isOpen('methods',t)?8:t.minute>=720&&t.minute<1080?4:0
    return Math.round((38+busy+(side===0?7:0)+variation)*10)/10
  }
  const daylight = Math.max(0,Math.sin((t.minute-420)*Math.PI/760))
  const sun = weatherOn(t.day)==='sun'?1:weatherOn(t.day)==='cloud'?.6:.25
  return Math.round((19+daylight*7*sun+(side===0?daylight*4.5*sun:.1)+variation)*10)/10
}

export function applyAction(book: RuleBook, original: Profile, action: Action, op: number, epoch: number, now: number): Result {
  const t = timeOf(epoch,now)
  const p = structuredClone(original)
  const changed: Team[] = []
  const team = () => structuredClone(book.teams.get(p.team) ?? newTeam(p.id))
  const near = (id: StationId) => reachable(p.pose,station(id))
  const result = (code: Code, more: Partial<Pick<Result,'report'|'startRun'>>={}): Result => {
    p.lastOp=op; p.lastCode=code
    return {profile:p,code,teams:changed,...more}
  }
  switch (action.kind) {
    case 'door': {
      const s = p.pose.scene
      if (action.at==='exit') {
        if(s==='campus'||!reachable(p.pose,{scene:s,...insideDoor}))return result('near')
        p.pose={...doors[s],yaw:Math.PI}
      } else {
        if(!reachable(p.pose,doors[action.at]))return result('near')
        p.pose={scene:action.at,x:0,y:-6.0,yaw:0}
      }
      return result('ok')
    }
    case 'rest':
      if(!near('bunk'))return result('near')
      if (p.restedAt!==undefined && t.total-p.restedAt<20) return result('wait')
      p.restedAt=t.total;p.energy=cap(p.energy+43)
      return result('rested')
    case 'meal':
      if(!near('counter') && !(action.choice==='snack'&&near('dormDesk')))return result('near')
      if (action.choice==='tray') {
        if(!isOpen('dining',t)) return result('closed')
        if(p.hasTray)return result('already')
        p.hasTray=true;return result('tray')
      }
      if(p.ateAt!==undefined&&t.total-p.ateAt<8)return result('wait')
      p.ateAt=t.total;p.fullness=cap(p.fullness+24)
      return result('snack')
    case 'eat':
      if(station(action.at).kind!=='table'||!near(action.at))return result('near')
      if(!p.hasTray)return result('noTray')
      p.hasTray=false;p.ateAt=t.total;p.fullness=cap(p.fullness+57);p.energy=cap(p.energy+8)
      const advice = recommendations(book.reports)
      for(let i=0;i<residents.length;i++) {
        if(reachable(station(action.at),residentPose(i,t,now,advice),3.4)) remember(p,residents[i].id,t.day)
      }
      return result('eat')
    case 'learn': {
      const kind = station(action.at).kind
      if(!near(action.at)||(kind!=='practice'&&kind!=='course'))return result('near')
      if(kind==='course'&&!isOpen('methods',t))return result('closed')
      if(action.pair!==1)return result('badPair')
      if (!p.methods) spend(p,7,4)
      p.methods=true
      if(kind==='course')remember(p,'teacher',t.day)
      return result('learned')
    }
    case 'borrow': {
      if(!near('loan')&&!near('dormDesk'))return result('near')
      const group=team()
      const project=group.projects[action.subject]
      if(!project||project.published) group.projects[action.subject]={samples:[]}
      p.subject=action.subject;changed.push(group)
      return result('gear')
    }
    case 'sample': {
      if(!near(action.at))return result('near')
      const source=station(action.at)
      if(source.kind!=='sample'||!source.subject||source.subject!==p.subject||source.side===undefined)return result('noGear')
      const group=team()
      const project=group.projects[source.subject]
      if(!project||project.published)return result('noGear')
      if(p.energy<3||p.fullness<2)return result('needsFood')
      const side = action.partner ? (1-source.side) as 0|1 : source.side
      const recent = (other: 0|1, minutes: number) => project.samples.some(s=>s.id.startsWith(p.id+'-')&&s.side===other&&Math.abs(t.total-s.minute)<minutes)
      if (action.partner && (group.members.length!==1 || !p.methods || !recent(source.side,6)))return result('partner')
      if (recent(side,2))return result('sameRead')
      if (project.samples.length>=40) {
        const replace=project.samples.findIndex(sample=>!project.analysis?.pairs.includes(sample.id))
        if (replace<0) return result('fullSamples')
        project.samples.splice(replace,1)
      }
      const assistant = action.partner ? (p.subject==='shade'?6:2) : undefined
      project.samples.push({id:p.id+'-'+op,by:p.name,side,minute:t.total,value:reading(p.subject,side,t,p.id+(assistant??0)),assistant})
      changed.push(group);spend(p,3,2)
      return result('sampled')
    }
    case 'review': {
      if((action.at!=='bench'&&action.at!=='dormDesk')||!near(action.at))return result('near')
      if(p.energy<9||p.fullness<7)return result('needsFood')
      const group=team()
      const project=p.subject&&group.projects[p.subject]
      if(!project||project.published)return result('noGear')
      const analysis=compare(project.samples,action.pairs)
      if(!analysis)return result('badPair')
      if(action.answer!==analysis.answer)return result('wrongAnswer')
      project.analysis=analysis;changed.push(group)
      spend(p,p.methods?4:9,5)
      if(near('bench')) remember(p,'xiao',t.day)
      return result('reviewed')
    }
    case 'publish': {
      if(!near('panel'))return result('near')
      const group=team(), subject=p.subject
      const project=subject&&group.projects[subject]
      if(!subject||!project||!project.analysis)return result('needReview')
      if(project.published)return result('already')
      const {answer,values,pairs}=project.analysis
      const authors=[...new Set(project.samples.filter(s=>pairs.includes(s.id)).map(s=>s.by))]
      if (authors.length<4 && !authors.includes(p.name)) authors.push(p.name)
      project.published=true;changed.push(group)
      remember(p,'teacher',t.day);spend(p,3,3)
      return result('published',{report:{id:p.id+'-'+op,subject,authors,answer,values,day:t.day}})
    }
    case 'run':
      if(!near('running'))return result('near')
      if(p.energy<12||p.fullness<9)return result('needsFood')
      return result('runStarted',{startRun:true})
    case 'meet': {
      const who=residents[action.npc]
      if(!reachable(p.pose,residentPose(action.npc,t,now,recommendations(book.reports))))return result('near')
      remember(p,who.id,t.day)
      return result('met')
    }
    case 'invite': {
      const other=book.people.get(action.member)
      if(!other||other.id===p.id||other.team===p.team)return result('missingInvite')
      const group=team()
      if(group.members.length>=4)return result('teamFull')
      if(!group.invites.includes(other.id)) group.invites=[...group.invites.slice(-15),other.id]
      changed.push(group)
      return result('invited')
    }
    case 'accept': {
      const group = book.teams.get(action.member)
      if(!group?.invites.includes(p.id))return result('missingInvite')
      if(group.members.length>=4)return result('teamFull')
      const old=team(), next=structuredClone(group)
      if(next.id===old.id)return result('already')
      if(Object.values(old.projects).some(project=>project.samples.length&&!project.published))return result('activeProject')
      old.members=old.members.filter(id=>id!==p.id)
      next.invites=next.invites.filter(id=>id!==p.id)
      next.members.push(p.id);p.team=next.id
      p.subject=next.projects.shade&&!next.projects.shade.published?'shade':next.projects.quiet?'quiet':undefined
      changed.push(old,next);return result('joinedTeam')
    }
  }
}

export function finishRun(profile: Profile, ms: number, now: number, epoch: number) {
  const p=structuredClone(profile)
  p.runs++;p.personalBest=Math.min(p.personalBest??Infinity,ms)
  spend(p,12,9)
  if(isOpen('run',timeOf(epoch,now)))remember(p,'runner',timeOf(epoch,now).day)
  return p
}
export function arrived(p: Point, leg: number) {
  return p.scene==='campus'&&Math.hypot(p.x-runRoute[leg].x,p.y-runRoute[leg].y)<1.55
}
