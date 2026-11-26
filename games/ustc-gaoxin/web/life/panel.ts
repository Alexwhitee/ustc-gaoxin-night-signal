import { doors, events, isOpen, map, residents, runRoute, sceneNames, stations, subjects, type Pose, type StationId, type Subject } from '../../life/content.ts'
import { compare, type PrivateProfile, type Project, type Report, type Team } from '../../life/rules.ts'
import type { Action, Person } from '../../life/protocol.ts'
import { hh, lang, sampleTime, tr } from './text.ts'

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, value = '', className = '') {
  const node = document.createElement(tag)
  if (value) node.textContent = value
  if (className) node.className = className
  return node
}

export const button = (text: string, click: () => void, emphasis = false) => {
  const node = el('button', text, emphasis ? 'primary' : '')
  node.type = 'button'
  node.addEventListener('click', click)
  return node
}

const field = (text: string, input: HTMLElement) => {
  const wrapper = el('label', text, 'field')
  wrapper.append(input)
  return wrapper
}

const option = (value: string, text: string) => {
  const node = el('option', text)
  node.value = value
  return node
}

function card(title: string, ...children: Node[]) {
  const node = el('section', '', 'card')
  node.append(el('h3', title), ...children)
  return node
}

export type PanelView = { map: true } | { team: true } | { chat: true } | { invite: true } | { settings: true } |
  { station: StationId } | { npc: number }
export type Chat = { name: string; text: string; scope: 'near' | 'team' }
export type Preferences = { mute: boolean; low: boolean; motion: boolean }
type Model = {
  profile: PrivateProfile
  team?: Team
  invites: { id: number; name: string }[]
  roster: Iterable<Person>
  reports: Report[]
  chats: Chat[]
  pose: Pose
  time: number
  leg: number
  invite: string
  settings: Preferences
  send(action: Action): void
  chat(scope: Chat['scope'], text: string): void
  setting<K extends keyof Preferences>(key: K, value: Preferences[K]): void
}

function readings(subject: Subject, project: Project) {
  const details = subjects[subject]
  const list = el('div')
  for (const s of project.samples.slice(-12)) {
    const author = s.assistant === undefined ? s.by : `${s.by} + ${residents[s.assistant].name[lang]}`
    list.append(el('div', `${details.sides[s.side][lang]} · ${s.value.toFixed(1)} ${details.unit} · ${sampleTime(s.minute)} · ${author}`, 'reading'))
  }
  if (project.samples.length >= 38 && !project.published) list.append(el('small', tr(
    '本课题保留 40 条。满额后新读数会替换较早且未用于复核的读数。',
    'This project keeps 40 readings. New readings replace older unselected readings at capacity.'),'muted'))
  else if (project.samples.length > 12) list.append(el('small', tr('复核时可查看所有样本。', 'All readings are available in analysis.'), 'muted'))
  return list
}

function chart(subject: Subject, values: [number, number]) {
  const node = el('div', '', 'chart')
  const details = subjects[subject]
  const max = Math.max(...values)*1.17
  values.forEach((value, side) => {
    const line = el('div', `${details.sides[side][lang]} · ${value.toFixed(2)} ${details.unit}`, 'reading')
    const bar = el('span', '', 'bar')
    bar.style.width = `${100 * value / max}%`
    line.append(bar)
    node.append(line)
  })
  return node
}

function reportCards(list: Report[]) {
  if (!list.length) return [el('p', tr('第一份成果将在组会展示后出现在这里。', 'The first report will appear here after its presentation.'), 'muted')]
  return list.map(r => card(subjects[r.subject].title[lang], chart(r.subject, r.values),
    el('p', tr(`第 ${r.day} 天 · ${r.authors.join('、')}`, `Day ${r.day} · ${r.authors.join(', ')}`), 'muted')))
}

function miniMap(p: Pose, leg: number, subject?: Subject) {
  const mini = el('canvas', '', 'mini')
  mini.width = 728
  const position = p.scene==='campus'?p:doors[p.scene]
  const detailed=position.x>10 && position.x<91 && -position.y>41 && -position.y<87
  mini.height = detailed ? 461 : 573
  const left = detailed?14:0, top=detailed?43:0
  const rows=detailed?46:map.height, cols=detailed?76:map.width
  const cellW=mini.width/cols, cellH=mini.height/rows
  const aria = tr('校园地图，标出你的位置、建筑入口和当前课题测点', 'Campus map with your position, entrances, and project stations')
  mini.setAttribute('role', 'img')
  mini.setAttribute('aria-label', aria)
  const ctx=mini.getContext('2d')!
  const place=(x:number,y:number)=>[(x-left+.5)*cellW,(-y-top+.5)*cellH] as const
  const ink: Record<string,string>={X:'#7b8e7d','=':'#a38f67',p:'#8c8770','~':'#508c8f'}
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    ctx.fillStyle=ink[map.rows[y+top]?.[x+left]]??'#334d3c'
    ctx.fillRect(Math.floor(x*cellW),Math.floor(y*cellH),Math.ceil(cellW),Math.ceil(cellH))
  }
  const dot = (point: {x:number;y:number}, title: string, color: string, xOffset = 8, yOffset = 0) => {
    const [x,y] = place(point.x,point.y)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x,y,4,0,Math.PI*2)
    ctx.fill()
    ctx.font = '18px system-ui, sans-serif'
    ctx.strokeStyle = '#20362b'
    ctx.lineWidth = 4
    ctx.strokeText(title,x+xOffset,y+5+yOffset)
    ctx.fillText(title,x+xOffset,y+5+yOffset)
  }
  dot(doors.dorm, tr('公寓','Residence'), '#ebd2a6', -78, 11)
  dot(doors.canteen, tr('食堂','Dining'), '#ebd2a6', 12, -1)
  dot(doors.library, tr('图教中心','Library'), '#ebd2a6')
  dot(doors.lab, tr('实验室','Lab'), '#ebd2a6')
  dot(stations.running, tr('永怀湖','Yonghuai Lake'), '#b2ded8')
  if (subject === 'shade') {
    dot(stations.sunny, 'A', '#fae38f',-22,-4)
    dot(stations.shade, 'B', '#fae38f',-22,12)
  }
  if (subject === 'quiet') dot(doors.library, 'A / B', '#fae38f',-35,-14)
  if (leg>=0 && runRoute[leg]) dot(runRoute[leg],tr('下一站','Next marker'),'#fff1a0',8,12)
  const [x,y] = place(position.x,position.y)
  ctx.save()
  ctx.translate(x,y)
  ctx.rotate(-p.yaw)
  ctx.fillStyle='#fff6b9'
  ctx.strokeStyle='#162a21'
  ctx.lineWidth=2
  ctx.beginPath()
  ctx.moveTo(0,-10)
  ctx.lineTo(6,6)
  ctx.lineTo(0,3)
  ctx.lineTo(-6,6)
  ctx.closePath()
  ctx.stroke()
  ctx.fill()
  ctx.restore()
  return mini
}

function review(at: StationId, m: Model) {
  const subject = m.profile.subject
  const project = subject && m.team?.projects[subject]
  if (!subject || !project?.samples.length) return el('p', tr('先借器材并记录两个测点的读数。','Borrow equipment and record both sites first.'), 'muted')
  if (project.published) return el('p', tr('本次结果已经公开。','This project is published.'), 'muted')
  const count = project.samples.length
  if (count < 4) return el('p', tr(`已采样 ${count}/4。每对各选择一条 A 和 B。`,`${count}/4 readings. Each pair needs one A and one B.`), 'muted')
  const form = el('form')
  form.append(el('p', tr('选两组各自相差不超过 15 分钟的同日读数，再比较平均值。',
    'Pick two pairs from the same day within 15 minutes each, then compare the averages.'), 'muted'))
  const rows = Array.from({length:4}, (_, i) => {
    const select = el('select')
    select.required = true
    select.append(option('', tr('选择样本','Choose a reading')))
    const side = i%2
    const unit = subjects[subject].unit
    for (const s of project.samples.filter(s => s.side === side)) {
      select.append(option(s.id, `${s.value.toFixed(1)} ${unit} · ${sampleTime(s.minute)} · ${s.by}`))
    }
    form.append(field(tr(`第 ${Math.floor(i/2)+1} 对 · ${side?'B':'A'}`, `Pair ${Math.floor(i/2)+1} · ${side?'B':'A'}`), select))
    return select
  })
  const conclusion = el('select')
  conclusion.required = true
  conclusion.append(option('', tr('选择结论','Choose a result')),
    ...subjects[subject].sides.map((name, i) => option(String(i), name[lang] + tr('读数更低',' has the lower reading'))),
    option('2', tr('差异小于 0.5','The difference is below 0.5')))
  const preview = el('div')
  const update = () => {
    const ids = rows.map(s => s.value)
    const analysis = compare(project.samples, ids)
    preview.replaceChildren()
    if (analysis) preview.append(chart(subject, analysis.values))
    else if (ids.every(Boolean)) preview.append(el('p', tr('请检查同日、时间差和重复样本。','Check the day, time window, and distinct readings.'), 'muted'))
  }
  form.append(preview, field(tr('比较结果','Comparison'), conclusion))
  for (const row of rows) row.addEventListener('change', update)
  const submit = el('button', tr('保存复核','Save analysis'), 'primary')
  form.append(submit)
  form.addEventListener('submit', event => {
    event.preventDefault()
    m.send({ kind: 'review', at, pairs: rows.map(s => s.value), answer: Number(conclusion.value) })
  })
  if (project.analysis) {
    project.analysis.pairs.forEach((id,i) => rows[i].value = id)
    conclusion.value = String(project.analysis.answer)
    update()
  }
  return form
}

export function render(target: PanelView, m: Model, root: HTMLElement, heading: HTMLElement) {
  root.replaceChildren()
  const title = (value: string) => heading.textContent = value
  const paragraph = (value: string) => el('p', value, 'muted')
  if ('map' in target) {
    title(tr('地图与课表','Map and schedule'))
    const clock = {total:m.time, day:Math.floor(m.time/1440)+1, minute:m.time%1440}
    root.append(miniMap(m.pose,m.leg,m.profile.subject))
    for (const event of events) {
      const row = el('div', '', 'event-row')
      row.append(el('strong', event.title[lang]), el('span', event.at.map(hh).join(' / ')),
        isOpen(event.id,clock) ? el('span',tr('进行中','On now'),'event-now') : el('span',sceneNames[event.scene][lang]))
      root.append(row)
    }
    const source = el('a','© OpenStreetMap','muted')
    source.href = 'https://www.openstreetmap.org/copyright'
    source.target = '_blank'
    source.rel = 'noreferrer'
    root.append(card(tr('操作','Controls'), paragraph(tr('WASD 或方向键移动。靠近桌子、门或人物时，按 E 互动。',
      'Move with WASD or the arrow keys. Press E near a table, door, or person.'))),source)
  } else if ('team' in target) {
    title(tr('课题','Projects'))
    for (const invite of m.invites) root.append(card(invite.name, button(tr('接受组队','Join project team'), () => m.send({kind:'accept',member:invite.id}), true)))
    for (const [id, info] of Object.entries(subjects)) {
      const project = m.team?.projects[id as Subject]
      const status = project?.published ? tr('已公开','Published') : project?.analysis ? tr('可组会展示','Ready to present') : tr('采样','Sampling')
      root.append(card(info.title[lang], paragraph(info.question[lang]), project ?
        el('p', `${status} · ${project.samples.length} ${tr('条样本','readings')}`) :
        paragraph(tr('在器材架或宿舍自习桌领取。','Collect equipment at the shelf or dorm desk.')),
        ...(project ? [readings(id as Subject, project)] : [])))
    }
    const memberList = el('div')
    const people = [...m.roster]
    for (const person of people) {
      if (person.id === m.profile.id) continue
      const row = el('div', '', 'roster-row')
      row.append(el('strong',person.name),el('span',sceneNames[person.scene][lang]))
      if (person.team !== m.profile.team && (m.team?.members.length ?? 1) < 4) {
        row.append(button(tr('组队','Invite'), () => m.send({kind:'invite',member:person.id})))
      } else if (person.team === m.profile.team) {
        row.append(el('span',tr('同组','Teammate')))
      }
      memberList.append(row)
    }
    const active = people.filter(person => person.team === m.profile.team).length
    root.append(card(tr('课题组','Project group'), paragraph(tr(
      `${m.team?.members.length ?? 1}/4 人 · ${active} 人在线 · 离线组员的数据保留在课题表。`,
      `${m.team?.members.length ?? 1}/4 members · ${active} online · Offline teammates’ data remains saved.`)), memberList))
  } else if ('chat' in target) {
    title(tr('聊天','Chat'))
    const list = el('div')
    list.id = 'talk-list'
    list.setAttribute('role','log')
    for (const chat of m.chats) addChat(list, chat)
    const form = el('form')
    form.id = 'chat-form'
    const scope = el('select')
    scope.setAttribute('aria-label',tr('聊天范围','Chat scope'))
    scope.append(option('near',tr('附近','Nearby')),option('team',tr('课题组','Team')))
    const input = el('input')
    input.required = true
    input.maxLength = 140
    input.placeholder = tr('说点什么','Write a message')
    input.setAttribute('aria-label',tr('聊天消息','Chat message'))
    const send = el('button',tr('发送','Send'),'primary')
    form.append(scope,input,send)
    form.addEventListener('submit',event => {
      event.preventDefault()
      if (!input.value.trim() || send.disabled) return
      m.chat(scope.value as Chat['scope'],input.value.trim())
      input.value = ''
      send.disabled = true
      window.setTimeout(() => send.disabled = false,5050)
    })
    root.append(list,form)
    requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; if (input.isConnected) input.focus() })
  } else if ('invite' in target) {
    title(tr('邀请同学','Invite someone'))
    const link = el('input')
    link.value = m.invite
    link.readOnly = true
    const copy = button(tr('复制邀请','Copy invite'), async () => {
      try {
        await navigator.clipboard.writeText(m.invite)
        copy.textContent = tr('已复制','Copied')
      } catch { link.select() }
    },true)
    root.append(paragraph(tr('把链接交给好友，就能进入同一个校园。每个人的进度保存在自己的浏览器对应的档案。',
      'Share this link to enter the same campus. Each browser keeps its own profile key.')),field(tr('校园邀请链接','Campus invite link'),link),copy)
  } else if ('settings' in target) {
    title(tr('设置','Settings'))
    for (const [key, name] of [
      ['mute',tr('静音','Mute')],
      ['low',tr('低画质','Low graphics quality')],
      ['motion',tr('减少动态效果','Reduce motion')],
    ] as const) {
      const input = el('input')
      input.type = 'checkbox'
      input.checked = m.settings[key]
      input.addEventListener('change',() => m.setting(key,input.checked))
      const row = el('label','', 'row')
      row.append(input,el('span',name))
      root.append(row)
    }
  } else if ('npc' in target) {
    const who = residents[target.npc]
    const memory = m.profile.memories[who.id]
    title(who.name[lang])
    root.append(paragraph(memory ? tr(`上次见面在第 ${memory.day} 天。`, `Last met on day ${memory.day}.`) :
      tr('在这里坐一会儿，聊聊今天。','Pause here and talk about today.')),
      button(tr('打个招呼','Say hello'),() => m.send({kind:'meet',npc:target.npc}),true))
  } else {
    const at = target.station
    const station = stations[at]
    title(station.name[lang])
    const choose = () => Object.entries(subjects).map(([subject, info]) => card(info.title[lang],
      paragraph(info.question[lang]),button(tr('领取器材','Collect equipment'),() => m.send({kind:'borrow',subject:subject as Subject}))))
    if (at === 'loan') root.append(...choose())
    if (station.kind === 'food') {
      root.append(paragraph(tr('取餐后在靠窗或长餐桌坐下。','Collect a tray and sit at either table.')),
        button(tr('取正餐','Collect meal tray'),() => m.send({kind:'meal',choice:'tray'}),true),
        button(tr('买点心','Have a snack'),() => m.send({kind:'meal',choice:'snack'})))
    }
    if (station.kind === 'course' || station.kind === 'practice') {
      root.append(card(tr('配对采样','Paired sampling'),paragraph(tr('测量 A、B 两处时，哪组能排除当天时间不同的影响？',
        'Which A and B comparison best controls for the time of day?')),
        ...['A 10:00 / A 10:04','A 10:00 / B 10:04','A 10:00 / B 16:30'].map((pair,i) =>
          button(pair,() => m.send({kind:'learn',at,pair:i})))))
    }
    if (at === 'dormDesk') {
      root.append(button(tr('吃份点心','Have a snack'),() => m.send({kind:'meal',choice:'snack'})), ...choose())
    }
    if (at === 'dormDesk' || at === 'bench') root.append(card(tr('数据复核','Analysis'),review(at,m)))
    if (station.kind === 'meeting') {
      const subject = m.profile.subject
      const project = subject && m.team?.projects[subject]
      if (subject && project && project.analysis) {
        root.append(card(subjects[subject].title[lang],chart(subject,project.analysis.values),
          project.published ? paragraph(tr('成果已公开。','This result is published.')) :
            button(tr('展示并公开','Present and publish'),() => m.send({kind:'publish'}),true)))
      } else root.append(paragraph(tr('用工位或宿舍自习桌复核样本后，可以在这里展示。','Review your samples at the bench or dorm desk before presenting here.')))
      root.append(...reportCards(m.reports.slice(0,4)))
    }
    if (station.kind === 'sample') {
      const partner = residents['subject' in station && station.subject === 'shade' ? 6 : 2].name[lang]
      root.append(button(tr('记录读数','Record a reading'),() => m.send({kind:'sample',at}),true),
        button(tr(`请 ${partner} 测对侧`,`Ask ${partner} for the other reading`),() => m.send({kind:'sample',at,partner:true})))
    }
    if (station.kind === 'board') root.append(...reportCards(m.reports))
    if (station.kind === 'run') {
      root.append(paragraph(tr('穿过逐个亮起的标记，再回到这里。20:30 有跑步社结伴。',
        'Follow the illuminated markers back here. The running club meets at 20:30.')))
      if (m.profile.personalBest !== undefined) root.append(el('p', tr(`个人最好 ${(m.profile.personalBest/1000).toFixed(1)} 秒`,
        `Personal best ${(m.profile.personalBest/1000).toFixed(1)} sec`)))
      root.append(button(tr('开始绕湖跑','Start lake run'),() => m.send({kind:'run'}),true))
    }
  }
}

export function addChat(list: HTMLElement, chat: Chat) {
  const near = list.scrollHeight-list.scrollTop-list.clientHeight<45
  const item = el('p')
  item.append(el('strong', `${chat.name}  `),el('span', chat.text))
  list.append(item)
  if (list.childElementCount > 48) list.firstElementChild?.remove()
  if (near) list.scrollTop = list.scrollHeight
}
