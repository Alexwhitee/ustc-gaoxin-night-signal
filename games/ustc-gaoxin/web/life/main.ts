import './life.css'
import { CAPACITY, LIFE_LAYOUT, LIFE_VERSION, NPC_FIRST, events, isOpen, residents, runRoute, sceneNames, stations, weatherOn, type Pose, type Scene } from '../../life/content.ts'
import { distance, interactionReach, move, reachable, targets, type Motion, type Target } from '../../life/geometry.ts'
import { cleanText, readFrame, ROOM_PATTERN, type Action, type Code, type Failure, type Frame, type Person, type Request } from '../../life/protocol.ts'
import type { PrivateProfile, Report, Team } from '../../life/rules.ts'
import { addChat, render, type Chat, type PanelView, type Preferences } from './panel.ts'
import { LifeView, personName, type VisualPeer } from './scenes.ts'
import { codes, failure, lang, minuteNow, timeText, tr } from './text.ts'

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const arrival = byId('arrival'), entrance = byId<HTMLFormElement>('entrance')
const entry = byId<HTMLButtonElement>('enter'), nameBox = byId<HTMLInputElement>('name')
const entryStatus = byId('entrance-status'), hud = byId('hud'), world = byId('world')
const useButton = byId<HTMLButtonElement>('use'), dialog = byId<HTMLDialogElement>('panel')
const panelMessage = byId('panel-message'), panelBody = byId('panel-body'), panelTitle = byId('panel-title'), notice = byId('stage-message')
const clock = byId('clock'), event = byId('event'), weather = byId('weather'), area = byId('area'), online = byId('online')
const energy = byId<HTMLMeterElement>('energy'), fullness = byId<HTMLMeterElement>('fullness')

const url = new URL(location.href)
let room = url.searchParams.get('room') ?? ''
const settingsKey = 'gaoxin-life.preferences'
const read = <T>(key: string): T | undefined => {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? undefined } catch { return }
}
const write = (key: string, value: object | string) => {
  try { localStorage.setItem(key,JSON.stringify(value)) } catch { /* Keep the active session available. */ }
}
const prefs: Preferences = { mute:false, low:false, motion:matchMedia('(prefers-reduced-motion: reduce)').matches, ...read<Partial<Preferences>>(settingsKey) }
type SavedSession = { token: string; name: string; pending?: Extract<Request,{type:'act'}> }
const storageKey = () => `gaoxin-life.${LIFE_LAYOUT}.${room}`
const lastRoomKey = `gaoxin-life.${LIFE_LAYOUT}.last-campus`
let saved = read<SavedSession>(storageKey())
let socket: WebSocket | undefined
let joined = false, active = false, autoRetry = true, pausedForReplacement = false
let retryCount = 0, retryTimer = 0
let profile: PrivateProfile | undefined
let team: Team | undefined
let invites: { id: number; name: string }[] = []
let leg = -1
let self = 0, epoch = 0, when = 740, latestTime = performance.now(), serverTotal = 0
let reports: Report[] = [], chats: Chat[] = [], panel: PanelView | undefined
let queuedRoster=false
let msgTimer = 0, pendingAt = 0, moveSeq = 0, authoritativeSeq = 0
let sending: Extract<Request,{type:'act'}> | undefined
const roster = new Map<number,Person>()
const peers = new Map<string,VisualPeer>()
const interpolation = new Map<string,{ x: number; y: number; yaw: number; end: number }>()
let pose: Pose = {scene:'campus', x:46,y:-55,yaw:Math.PI}
let confirmed = {...pose}
let yaw = pose.yaw, correctedScene = ''
const keys = new Set<string>()
const moveKeys = ['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown']
const radians = (value: number) => Math.atan2(Math.sin(value),Math.cos(value))
let stride = 0
let lastStep = performance.now(), lastHud = 0, lastMove = -1000, attempted = false
let lastInput: Motion = {forward:0,side:0,yaw}
let stopped = false, target: Target | {kind:'npc'; id:number; point:Pose} | undefined
let audio: AudioContext | undefined, sounds: GainNode | undefined, wind: BiquadFilterNode | undefined
let environment: GainNode | undefined
let view: LifeView | undefined


function copyStrings() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  document.title = tr('高新日常','Gaoxin Campus Life')
  for (const [id,value] of Object.entries({
    eyebrow:tr('中国科学技术大学 · 高新校区','University of Science and Technology of China'),
    title:tr('高新日常','Gaoxin Campus Life'),
    'arrive-note':tr('从宿舍出门。去上课、找人吃饭，或者一起完成一项研究。','Head out from the residence. Attend a workshop, meet for lunch, or run a study with friends.'),
    'name-label':tr('你的称呼','Your name'),
    'energy-title':tr('精力','Energy'),
    'full-title':tr('饱腹','Fullness'),
    language:tr('English','中文'),
  })) byId(id).textContent = value
  entry.textContent = room ? tr('进入校园','Enter campus') : tr('创建校园','Create campus')
  for (const [id,value] of Object.entries({
    share:tr('邀请','Invite'), 'map-toggle':tr('地图与课表','Map'), 'team-toggle':tr('课题','Projects'), 'chat-toggle':tr('聊天','Chat'),
  })) byId(id).querySelector('span')!.textContent = value
  byId('settings-toggle').setAttribute('aria-label',tr('设置','Settings'))
  byId('close').setAttribute('aria-label',tr('关闭','Close'))
  nameBox.placeholder = tr('同学','Student')
  const language = new URL(location.href)
  if (lang === 'zh') language.searchParams.set('lang','en')
  else language.searchParams.delete('lang')
  byId<HTMLAnchorElement>('language').href = language.href
}
copyStrings()
const lastRoom = read<string>(lastRoomKey)
if (!room && lastRoom && ROOM_PATTERN.test(lastRoom)) {
  const link = byId<HTMLAnchorElement>('continue')
  const resume = new URL(location.href)
  resume.searchParams.set('room',lastRoom)
  link.href = resume.href
  link.textContent = tr('回到上次的校园','Return to the last campus')
  byId('continue-row').hidden = false
}
if (!nameBox.value) nameBox.value = saved?.name ?? read<string>('gaoxin-life.name') ?? ''

function show(message: string) {
  clearTimeout(msgTimer)
  const place = dialog.open ? panelMessage : notice
  place.textContent = message
  msgTimer = window.setTimeout(() => place.textContent = '',4200)
}

function toggleAudio() {
  if (prefs.mute && !audio) return
  if (!audio) {
    audio = new AudioContext()
    sounds = audio.createGain()
    environment = audio.createGain()
    wind = audio.createBiquadFilter()
    wind.type = 'lowpass'
    const sample = audio.createBuffer(1, Math.floor(audio.sampleRate*2.4), audio.sampleRate)
    const data = sample.getChannelData(0)
    let filtered = 0
    for (let i=0; i<data.length; i++) {
      filtered = .84*filtered + (Math.random()*2-1)*.16
      data[i] = filtered
    }
    const grass = audio.createBufferSource()
    grass.buffer = sample
    grass.loop = true
    grass.connect(wind).connect(environment).connect(sounds).connect(audio.destination)
    grass.start()
  }
  sounds!.gain.setTargetAtTime(prefs.mute ? 0 : .18,audio.currentTime,.07)
  ambience()
  void audio.resume().catch(() => {})
}

function ambience() {
  if (!audio || !environment || !wind) return
  const raining = weatherOn(Math.floor(when/1440)+1) === 'rain'
  wind.frequency.setTargetAtTime(pose.scene === 'campus' ? (raining ? 890 : 540) : pose.scene === 'canteen' ? 460 : 200,audio.currentTime,.4)
  environment.gain.setTargetAtTime(pose.scene === 'campus' ? .27 : .085,audio.currentTime,.4)
}

function chime(code?: Code) {
  if (!audio || !sounds || prefs.mute || audio.state !== 'running') return
  const now = audio.currentTime
  const oscillator = audio.createOscillator()
  const volume = audio.createGain()
  oscillator.type='sine'
  oscillator.frequency.value = code === 'sampled' || code === 'published' ? 660 : code ? 480 : 170
  volume.gain.setValueAtTime(.001,now)
  volume.gain.exponentialRampToValueAtTime(code ? .12 : .065,now+.014)
  volume.gain.exponentialRampToValueAtTime(.001,now+.13)
  oscillator.connect(volume).connect(sounds)
  oscillator.start()
  oscillator.stop(now+.15)
}

function send(m: Request) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(m))
}

function action(a: Action) {
  if (!joined || !profile || (sending && performance.now()-pendingAt<2500)) return
  if (sending) {
    if (JSON.stringify(sending.action) !== JSON.stringify(a)) {
      show(tr('还有一项操作在等待确认。','An action is still awaiting confirmation.'))
      return
    }
  } else {
    sending = {type:'act',op:profile.lastOp+1,action:a}
    if (saved) { saved.pending = sending; write(storageKey(),saved) }
  }
  pendingAt = performance.now()
  send(sending)
}

function refreshPanel() {
  if (!panel || !profile) return
  const shareUrl = new URL('/life.html',location.origin)
  shareUrl.searchParams.set('room',room)
  if (lang === 'en') shareUrl.searchParams.set('lang','en')
  const choices = 'station' in panel && (panel.station==='dormDesk' || panel.station==='bench')
    ? [...panelBody.querySelectorAll<HTMLSelectElement>('form select')].map(item=>item.value) : []
  render(panel,{profile,team,invites,roster:roster.values(),reports,chats,pose,time:when,leg,
    invite:shareUrl.href,settings:prefs,send:action,
    chat: (scope,text) => {
      if (joined) send({type:'chat',scope,text})
      else show(tr('连接恢复后可聊天。','Chat resumes after reconnecting.'))
    },
    setting(key,value) {
      prefs[key] = value
      write(settingsKey,prefs)
      if (key === 'low') view?.quality(prefs.low)
      if (key === 'mute') toggleAudio()
    },
  },panelBody,panelTitle)
  if (choices.length) {
    const updated = [...panelBody.querySelectorAll<HTMLSelectElement>('form select')]
    updated.forEach((item,i) => {
      if ([...item.options].some(option=>option.value===choices[i])) item.value = choices[i]
    })
    updated[0]?.dispatchEvent(new Event('change'))
  }
}

function stopInput() {
  keys.clear()
}

function openPanel(which: PanelView) {
  if (!profile) return
  stopInput()
  panelMessage.textContent = ''
  panel = which
  refreshPanel()
  if (!dialog.open) dialog.showModal()
}
dialog.addEventListener('close',() => {if (!dialog.open) panel=undefined;keys.clear()})
byId('close').addEventListener('click',() => dialog.close())
dialog.addEventListener('click', e => { if (e.target === dialog && e.clientX < dialog.getBoundingClientRect().left) dialog.close() })
byId('map-toggle').addEventListener('click',() => openPanel({map:true}))
byId('team-toggle').addEventListener('click',() => openPanel({team:true}))
byId('chat-toggle').addEventListener('click',() => openPanel({chat:true}))
byId('share').addEventListener('click',() => openPanel({invite:true}))
byId('settings-toggle').addEventListener('click',() => openPanel({settings:true}))

function changePlace(next: Pose) {
  pose = {...next}
  confirmed = {...next}
  correctedScene = next.scene
  yaw = next.yaw
  keys.clear()
  peers.clear()
  interpolation.clear()
  ambience()
  previewOnline()
}

function previewOnline() {
  if (correctedScene) area.textContent = sceneNames[pose.scene][lang]
  online.textContent = joined ? tr(`${roster.size} / ${CAPACITY} 人在线`,`${roster.size} / ${CAPACITY} online`) :
    tr('重新连接中','Reconnecting')
  document.body.dataset.online = String(roster.size)
}

type Message =
  | {type:'joined'; seat:number; id:number; resume:string; epoch:number; roster:Person[]; reports:Report[]}
  | {type:'error'; reason:Failure}
  | {type:'profile'; profile:PrivateProfile; team?:Team; invites:{id:number;name:string}[]; run?:{leg:number}}
  | {type:'presence'; person?:Person; removed?:number}
  | {type:'report'; report:Report}
  | ({type:'chat'} & Chat)
  | {type:'ack'; op?:number; code:Code}

function handle(data: Message) {
  if (data.type === 'joined') {
    joined = true
    active = true
    retryCount = 0
    self = data.seat
    moveSeq = authoritativeSeq = 0
    epoch = data.epoch
    serverTotal = 0
    when = minuteNow(epoch,Date.now())
    roster.clear()
    for (const p of data.roster) roster.set(p.seat,p)
    reports = data.reports
    document.body.dataset.reports = String(reports.length)
    correctedScene = ''
    saved = {token:data.resume, name:roster.get(self)?.name ?? nameBox.value.trim(),
      pending:saved?.token === data.resume ? saved.pending : undefined}
    sending = saved.pending
    write(storageKey(),saved)
    write('gaoxin-life.name',saved.name)
    write(lastRoomKey,room)
    if (attempted) show(tr('已返回校园。','You are back on campus.'))
    else show(tr('WASD 或方向键移动 · E 互动','WASD or arrow keys to move · E to interact'))
    attempted = true
    arrival.hidden = true
    hud.hidden = false
    document.title = tr('高新日常','Gaoxin Campus Life')
    document.body.dataset.connected = 'true'
    previewOnline()
    if (sending) { pendingAt=performance.now();send(sending) }
  } else if (data.type === 'error') {
    autoRetry = false
    entry.disabled = false
    entryStatus.textContent = failure[data.reason]
    if (active) {
      show(failure[data.reason])
      arrival.hidden = false
    }
  } else if (data.type === 'profile') {
    profile = data.profile
    team = data.team
    invites = data.invites
    leg = data.run?.leg ?? -1
    energy.value = profile.energy
    fullness.value = profile.fullness
    document.body.dataset.leg = String(leg)
    document.body.dataset.samples = String(profile.subject ? team?.projects[profile.subject]?.samples.length ?? 0 : 0)
    document.body.dataset.team = String(profile.team)
    document.body.dataset.methods = String(profile.methods)
    document.body.dataset.runs = String(profile.runs)
    document.body.dataset.published = String(!!(profile.subject && team?.projects[profile.subject]?.published))
    if (correctedScene !== profile.pose.scene) changePlace(profile.pose)
    if (panel && !('chat' in panel) && !('settings' in panel) && !('invite' in panel)
      && !(dialog.querySelector('select:focus') || dialog.querySelector('input:focus'))) refreshPanel()
  } else if (data.type === 'presence') {
    if (data.person) roster.set(data.person.seat,data.person)
    if (data.removed !== undefined) roster.delete(data.removed)
    previewOnline()
    if (panel && 'team' in panel && !queuedRoster) {
      queuedRoster=true
      requestAnimationFrame(()=>{
        queuedRoster=false
        if (panel && 'team' in panel) refreshPanel()
      })
    }
  } else if (data.type === 'report') {
    reports = [data.report,...reports.filter(r => r.id !== data.report.id)].slice(0,36)
    document.body.dataset.reports = String(reports.length)
    if (panel && 'station' in panel && (panel.station === 'exhibit' || panel.station === 'panel')) refreshPanel()
  } else if (data.type === 'chat') {
    chats = [...chats.slice(-47),data]
    const list = byId('talk-list')
    if (list) addChat(list,data)
    else show(`${data.name} · ${data.text}`)
  } else if (data.type === 'ack') {
    document.body.dataset.ack = data.code
    const acted = data.op !== undefined && data.op === sending?.op ? sending : undefined
    if (acted) {
      sending = undefined
      if (saved) { delete saved.pending; write(storageKey(),saved) }
      if (profile && data.code !== 'retry' && data.code !== 'rate' && data.code !== 'already') profile.lastOp = Math.max(profile.lastOp,acted.op)
    }
    const message = codes[data.code][lang]
    if (message) show(message)
    if (data.code === 'runStarted' && dialog.open) dialog.close()
    if (['sampled','learned','published','rested','eat','runFinished','gear','reviewed'].includes(data.code)) chime(data.code)
  }
}

function receiveFrame(f: Frame) {
  const mine = f.actors[0]
  if (!joined || mine.seat !== self) return
  const now = performance.now()
  if (f.time >= serverTotal) {
    if (f.time > serverTotal) latestTime = now
    serverTotal = f.time
  }
  confirmed = {scene:f.scene,x:mine.x,y:mine.y,yaw:mine.yaw}
  if (f.scene !== pose.scene) changePlace(confirmed)
  authoritativeSeq = f.seq
  if (distance(pose,confirmed) > 2.7) {
    pose.x = mine.x
    pose.y = mine.y
  }
  const seen = new Set<string>()
  for (const p of f.actors.slice(1)) {
    const id = String(p.seat)
    seen.add(id)
    const name = p.seat >= NPC_FIRST ? personName(p.seat,lang) : roster.get(p.seat)?.name ?? ''
    const existing = peers.get(id)
    if (!existing || Math.hypot(p.x-existing.x,p.y-existing.y)>18) peers.set(id,{...p,id,name})
    else {
      Object.assign(existing,{moving:p.moving,detailed:p.detailed,name})
      interpolation.set(id,{x:p.x,y:p.y,yaw:p.yaw,end:now+(p.detailed?108:480)})
    }
  }
  if (f.full) for (const key of peers.keys()) if (!seen.has(key)) {peers.delete(key);interpolation.delete(key)}
}

function connect() {
  clearTimeout(retryTimer)
  autoRetry = true
  pausedForReplacement = false
  const address = new URL('/life/socket',location.origin)
  address.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  address.searchParams.set('room',room)
  const ws = new WebSocket(address)
  ws.binaryType = 'arraybuffer'
  socket = ws
  ws.addEventListener('open',() => send({type:'join',version:LIFE_VERSION,name:nameBox.value,resume:saved?.token}))
  ws.addEventListener('message',e => {
    if (socket !== ws) return
    if (e.data instanceof ArrayBuffer) {
      const f = readFrame(e.data)
      if (f) receiveFrame(f)
    } else {
      try { handle(JSON.parse(e.data) as Message) } catch (error) { console.error(error) }
    }
  })
  ws.addEventListener('close',e => {
    if (socket !== ws) return
    joined = false
    document.body.dataset.connected = 'false'
    keys.clear()
    if (e.code === 4004) {
      autoRetry = false
      pausedForReplacement = true
      entryStatus.textContent = tr('档案已在另一个窗口打开。','This profile is open in another window.')
    }
    if (active) previewOnline()
    if (active && autoRetry) {
      show(tr('正在恢复连接，档案已保留。','Reconnecting. Your profile is saved.'))
      retryTimer = window.setTimeout(connect,Math.min(5000,500*2**retryCount++))
    } else {
      arrival.hidden = false
      entry.disabled = false
      if (!entryStatus.textContent) entryStatus.textContent = failure.unavailable
    }
  })
}

entrance.addEventListener('submit',async e => {
  e.preventDefault()
  if (!view || !cleanText(nameBox.value,18)) return
  if (ROOM_PATTERN.test(room) && !pausedForReplacement) saved = read<SavedSession>(storageKey())
  entry.disabled = true
  entryStatus.textContent = tr('正在打开校园…','Opening campus…')
  toggleAudio()
  try {
    if (!room) {
      const response = await fetch('/life/create',{method:'POST'})
      if (!response.ok) throw new Error('create')
      const result = await response.json() as {room:string}
      if (!ROOM_PATTERN.test(result.room)) throw new Error('create')
      room = result.room
      byId('continue-row').hidden = true
      url.searchParams.set('room',room)
      history.replaceState(null,'',url)
      copyStrings()
    } else if (!ROOM_PATTERN.test(room)) {
      entryStatus.textContent = failure.room
      entry.disabled = false
      return
    }
    connect()
  } catch {
    entryStatus.textContent = failure.unavailable
    entry.disabled = false
  }
})

const order = new Map<Scene,Target[]>()
function nearest() {
  let choices = order.get(pose.scene)
  if (!choices) { choices = targets(pose.scene); order.set(pose.scene,choices) }
  const aim = (p: Pose | Target['point']) => {
    const d = distance(pose,p)
    if (d > interactionReach(pose.scene) || !reachable(pose,p) || !reachable(confirmed,p)) return Infinity
    const forward = (pose.x-p.x)*Math.sin(yaw)+(p.y-pose.y)*Math.cos(yaw)
    return d-forward*.22
  }
  let score = Infinity
  target = undefined
  for (const choice of choices) {
    const table = choice.kind==='station' && stations[choice.id].kind==='table' && profile?.hasTray
    const value = aim(choice.point)-(table?2.4:0)
    if (value < score) { target=choice;score=value }
  }
  for (const peer of peers.values()) {
    if (peer.seat < NPC_FIRST) continue
    const point = {scene:pose.scene,x:peer.x,y:peer.y,yaw:peer.yaw}
    const value = aim(point)+.42
    if (value < score) { target={kind:'npc',id:peer.seat-NPC_FIRST,point};score=value }
  }
  useButton.hidden = !target
  if (target) {
    const label = target.kind === 'station' ? stations[target.id].name[lang] :
      target.kind === 'npc' ? residents[target.id].name[lang] :
        target.id === 'exit' ? tr('返回校园','Exit to campus') : sceneNames[target.id][lang]
    byId('target').textContent = label
    document.body.dataset.target = target.kind === 'npc' ? residents[target.id].id : target.id
  } else delete document.body.dataset.target
}

function use() {
  if (!joined || dialog.open) return
  nearest()
  if (!target) return
  if (target.kind === 'door') action({kind:'door',at:target.id})
  else if (target.kind === 'npc') openPanel({npc:target.id})
  else {
    const {id} = target
    const kind = stations[id].kind
    if (kind === 'rest') action({kind:'rest'})
    else if (kind === 'table') action({kind:'eat',at:id})
    else if (kind === 'sample' && (!profile?.methods || team?.members.length !== 1)) action({kind:'sample',at:id})
    else openPanel({station:id})
  }
}
useButton.addEventListener('click',use)
window.addEventListener('blur',() => keys.clear())
document.addEventListener('visibilitychange',() => keys.clear())
document.addEventListener('keydown',e => {
  if (!joined || dialog.open || e.metaKey || e.ctrlKey || e.altKey) return
  if (moveKeys.includes(e.code)) { e.preventDefault(); keys.add(e.code); return }
  if (e.repeat) return
  if (e.code === 'KeyE') use()
  if (e.code === 'KeyM') openPanel({map:true})
  if (e.code === 'KeyJ') openPanel({team:true})
  if (e.code === 'KeyT') openPanel({chat:true})
  if (e.code === 'KeyI') openPanel({invite:true})
})
document.addEventListener('keyup',e => keys.delete(e.code))

function frame(now: number) {
  const dt = Math.min(.045, Math.max(.001,(now-lastStep)/1000))
  lastStep = now
  if (joined && profile) {
    const input: Motion = {forward:0,side:0,yaw}
    if (!dialog.open && !document.hidden) {
      const key = (wasd: string,arrow:string) => Number(keys.has(wasd)||keys.has(arrow))
      input.forward=key('KeyW','ArrowUp')-key('KeyS','ArrowDown')
      input.side=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')
      if (input.forward || input.side) yaw=Math.atan2(-input.side,input.forward)
      input.yaw=yaw
    }
    const moving = !!(input.forward || input.side)
    const changed = input.forward !== lastInput.forward || input.side !== lastInput.side || Math.abs(input.yaw-lastInput.yaw)>.014
    if (now-lastMove >= 202 && (moving || changed || stopped)) {
      send({type:'move',seq:++moveSeq,input})
      stopped = !moving && (lastInput.forward!==0 || lastInput.side!==0)
      lastInput = input
      lastMove = now
    }
    const oldStride = stride, oldX = pose.x, oldY = pose.y
    move(pose,input,dt)
    if (Math.hypot(pose.x-oldX,pose.y-oldY)>.001) {
      stride+=dt
      if (Math.floor(stride/.39)!==Math.floor(oldStride/.39))chime()
    } else stride=0
    const error = distance(pose,confirmed)
    if (!moving || (error>1.65 && authoritativeSeq>0)) {
      const gain = Math.min(dt*(moving ? 2 : 9),1)
      pose.x += (confirmed.x-pose.x)*gain
      pose.y += (confirmed.y-pose.y)*gain
    }
    pose.yaw = yaw
    for (const [id, to] of interpolation) {
      const current = peers.get(id)
      if (!current) continue
      const portion = Math.min(1,dt*1000/Math.max(dt*1000,to.end-now))
      current.x += (to.x-current.x)*portion
      current.y += (to.y-current.y)*portion
      current.yaw = radians(current.yaw+radians(to.yaw-current.yaw)*portion)
      if (portion === 1) interpolation.delete(id)
    }
    if (now-lastHud>95) {
      const next = serverTotal || minuteNow(epoch,Date.now())
      const tick = next+Math.max(0,Math.floor((now-latestTime)/2000))
      when = Math.min(next+1,tick)
      clock.textContent = timeText(when)
      const t = {total:when,minute:when%1440,day:Math.floor(when/1440)+1}
      const w = weatherOn(t.day)
      weather.textContent = w === 'rain' ? tr('小雨','Light rain') : w === 'cloud' ? tr('多云','Cloudy') : tr('晴','Clear')
      const onsite = events.find(a => a.scene === pose.scene && isOpen(a.id,t))
      event.textContent = leg>=0 ? tr(`绕湖跑 ${leg+1}/${runRoute.length} · M 查看下一站`,
        `Lake run ${leg+1}/${runRoute.length} · M for the next marker`) : onsite?.title[lang] ?? ''
      if (!dialog.open) nearest()
      const attributes = document.body.dataset
      attributes.scene = pose.scene
      attributes.x = pose.x.toFixed(3)
      attributes.y = pose.y.toFixed(3)
      attributes.yaw = yaw.toFixed(3)
      attributes.time = String(when)
      lastHud = now
    }
  }
  if (!document.hidden) view?.draw(pose,peers,now,active?when:850,leg,target?.point,prefs.motion,saved?.name??'',self)
  if (view) requestAnimationFrame(frame)
}
try {
  view = await LifeView.create(world,lang)
  view.quality(prefs.low)
  entry.disabled = false
} catch (error) {
  console.error(error)
  entryStatus.textContent = tr('校园地图加载失败。刷新页面后可重试。','The campus map could not load. Refresh to try again.')
}

if (view) requestAnimationFrame(frame)
