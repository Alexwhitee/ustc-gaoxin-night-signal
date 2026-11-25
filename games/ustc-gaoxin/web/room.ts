import Phaser from 'phaser'
import { decodeRawMap, Game, RuleLibrary, snapshot, type Dir, type EntitySnap, type RawChunk, type WorldIndex } from '@openworld/engine'
import { loadBundle } from '@openworld/runtime/src/bundle.ts'
import { useGame } from '@openworld/runtime/src/game.ts'
import { WorldScene } from '@openworld/runtime/src/render/scene.ts'
import { cleanText, symbols, type ChatLine, type Mission, type PlayerView, type Point, type Reply, type Request } from './protocol.ts'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const join = $<HTMLFormElement>('#join')
const name = $<HTMLInputElement>('#name')
const button = $<HTMLButtonElement>('#join-button')
const message = $<HTMLInputElement>('#message')
const reader = $<HTMLButtonElement>('#read')
const console = $('#signals')
const clue = $('#clue')
const mini = $<HTMLCanvasElement>('#map')
const log = $('#messages')
const url = new URL(location.href)
let room = url.searchParams.get('room') ?? undefined
let resume = room ? sessionStorage.getItem(`gaoxin:${room}`) ?? undefined : undefined
let socket: WebSocket | undefined
let id = ''
let playing = false
let reconnect = 0
let disconnectAt = 0
let noticeTimer = 0
let chatSentAt = -Infinity
let latest: PlayerView[] = []
let mission: Mission | undefined
const bubbles = new Map<string, { text: string; until: number }>()
const keys: Dir[] = []
const directions: Record<string, Dir> = { w: 'up', s: 'down', a: 'left', d: 'right', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }
const outfits = ['Villager4', 'Woman', 'Villager5', 'Villager2', 'Villager3', 'Villager']
const scene = new WorldScene()
const labels = new Map<string, HTMLDivElement>()

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path)
  if (!res.ok) throw new Error(path)
  return res.json()
}
function send(data: Request) {
  if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 4096) socket.send(JSON.stringify(data))
}
function input() { send({ type: 'input', direction: keys.at(-1) ?? null }) }
function release() { keys.length = 0; input() }
function notice(text: string) {
  $('#notice').textContent = text
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => { $('#notice').textContent = '' }, 3500)
}
function addLine(line: ChatLine) {
  const li = document.createElement('li')
  const author = document.createElement('strong')
  author.textContent = line.name + ' '
  li.append(author, line.text)
  log.append(li)
  if (log.children.length > 30) log.firstElementChild?.remove()
  log.scrollTop = log.scrollHeight
}
function screenLabel(key: string, text: string, x: number, y: number, remote = false, bubble?: string) {
  let label = labels.get(key)
  if (!label) {
    label = document.createElement('div')
    label.className = remote ? 'world-label' : 'world-label place'
    label.append(document.createElement('span'), document.createElement('span'))
    label.children[0].className = 'bubble'
    $('#labels').append(label)
    labels.set(key, label)
  }
  const first = label.children[0] as HTMLElement
  if (first.textContent !== (bubble ?? '')) first.textContent = bubble ?? ''
  first.hidden = !bubble
  if (label.children[1].textContent !== text) label.children[1].textContent = text
  label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`
  label.hidden = x < -30 || y < -30 || x > innerWidth + 30 || y > innerHeight + 30
}
function near(who: Point, p: Point) { return Math.abs(who[0] - p[0]) + Math.abs(who[1] - p[1]) <= 1 }
function resetRoom(text: string) {
  playing = false
  id = ''
  latest = []
  mission = undefined
  bubbles.clear()
  if (room) sessionStorage.removeItem(`gaoxin:${room}`)
  resume = undefined
  $('#entry').hidden = false
  $('#hud').hidden = true
  $('#join-status').textContent = text
  button.disabled = false
  button.textContent = room ? '加入房间' : '创建好友房间'
}
try {
  const [game, index, raw, layout] = await Promise.all([
    loadBundle('./game/'), get<WorldIndex>('./game/world/index.json'),
    get<RawChunk>('./game/world/maps/campus.json'),
    get<{ version: string; pads: Point[]; reader: Point; console: Point; landmarks: { id: string; label: string; x: number; y: number }[] }>('./room-map.json'),
  ])
  useGame(game)
  const map = decodeRawMap(raw.map, game.terrainChars)
  const look = Game.create({ ...index, npcs: [], quests: [], steps: [] }, game.ontology(), new RuleLibrary(game.rules))
  look.loadChunk({ map, entities: [] })
  const basis = snapshot(look.engine)
  basis.hour = 20.25
  const walkingMap = document.createElement('canvas')
  walkingMap.width = map.width * 2
  walkingMap.height = map.height * 2
  const ground = walkingMap.getContext('2d')!
  const terrain = game.ontology().terrains
  map.terrain.forEach((tile, i) => {
    ground.fillStyle = terrain[tile]?.color ?? '#17282d'
    ground.fillRect((i % map.width) * 2, Math.floor(i / map.width) * 2, 2, 2)
  })
  for (const place of layout.landmarks) {
    ground.fillStyle = '#edda99'
    ground.fillRect(place.x * 2 - 1, place.y * 2 - 1, 4, 4)
  }
  const mapContext = mini.getContext('2d')!
  const drawMap = () => {
    mapContext.clearRect(0, 0, mini.width, mini.height)
    mapContext.drawImage(walkingMap, 0, 0)
    mapContext.fillStyle = '#de9cf2'
    const goals = mission?.stage === 0 ? layout.pads : mission?.stage === 1 ? [layout.reader, layout.console] : []
    for (const [x, y] of goals) mapContext.fillRect(x * 2 - 2, y * 2 - 2, 5, 5)
    for (const player of latest) {
      mapContext.fillStyle = player.id === id ? '#ffffff' : '#74e8e1'
      mapContext.fillRect(player.x * 2 - 1, player.y * 2 - 1, 4, 4)
    }
  }
  const read = () => send({ type: 'interact', target: 'reader' })
  reader.onclick = read
  for (const symbol of symbols) {
    const element = document.createElement('button')
    element.type = 'button'
    element.textContent = symbol
    element.onclick = () => send({ type: 'interact', target: 'console', symbol })
    console.append(element)
  }
  const redraw = () => {
    const me = latest.find(player => player.id === id)
    if (!me || !mission) return
    const entities: EntitySnap[] = latest.map(player => ({
      ...player, type: 'actor/person/player', sprite: 'actor/person/player',
      look: outfits[player.outfit], statuses: [], tags: ['agent', 'person', 'player'],
    }))
    scene.applyFrame({ ...basis, player: { ...basis.player, ...me }, entities })
    const count = `在线 ${latest.length} / 6`
    if ($('#online').textContent !== count) $('#online').textContent = count
    const status = mission.stage === 0
      ? `图教中心广场有两块感应板。请两人分别站上去，保持三秒。已站上 ${mission.pads.filter(Boolean).length}/2 · ${mission.hold.toFixed(1)}/3 秒`
      : mission.stage === 1
        ? `一人在东岸读录音，另一人在北岸按顺序输入三个符号。已输入 ${mission.signals}/3`
        : '广播恢复了。你们一起完成了任务。'
    if ($('#mission').textContent !== status) $('#mission').textContent = status
    const here: Point = [me.x, me.y]
    reader.hidden = !(mission.stage === 1 && near(here, layout.reader))
    console.hidden = !(mission.stage === 1 && near(here, layout.console))
    for (const b of console.querySelectorAll('button')) b.disabled = !mission.reading
    if (reader.hidden) clue.hidden = true
    drawMap()
  }
  scene.hooks = { onFx: () => {}, onFrame: () => {}, onReady: () => {
    scene.setMuted(true)
    scene.setMap(map)
    scene.events.on('postupdate', paintLabels)
    button.textContent = room ? '加入房间' : '创建好友房间'
    button.disabled = false
    if (resume) connect()
  } }
  function paintLabels() {
    const active = new Set<string>()
    if (playing) {
      const tag = (key: string, text: string, at: Point) => {
        active.add(key)
        const { x, y } = scene.screenOfTile(...at)
        screenLabel(key, text, x, y)
      }
      for (const place of layout.landmarks) tag(place.id, place.label, [place.x, place.y])
      if (mission?.stage === 0) {
        layout.pads.forEach((at, i) => tag('pad' + i, `感应板 ${i + 1}${mission?.pads[i] ? ' ●' : ' ○'}`, at))
      } else if (mission?.stage === 1) {
        tag('reader', '东岸录音机', layout.reader)
        tag('console', '北岸调频台', layout.console)
      }
      for (const player of latest) {
        const pos = scene.screenOf(player.id)
        if (!pos) continue
        const bubble = bubbles.get(player.id)
        active.add(player.id)
        screenLabel(player.id, player.name, pos.x, pos.y, true, bubble && bubble.until > performance.now() ? bubble.text : undefined)
      }
    }
    for (const [key, label] of labels) if (!active.has(key)) { label.remove(); labels.delete(key) }
  }
  new Phaser.Game({ type: Phaser.WEBGL, parent: 'game', pixelArt: true, backgroundColor: '#0b141d', scene: [scene],
    scale: { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight }, input: { keyboard: false } })

  function connect() {
    const previous = socket
    previous?.close()
    window.clearTimeout(reconnect)
    button.disabled = true
    $('#join-status').textContent = '正在连接…'
    const current = new WebSocket(new URL('./socket', location.href).href.replace(/^http/, 'ws'))
    socket = current
    current.onopen = () => send({ type: 'join', version: layout.version, room, name: name.value, resume })
    current.onmessage = event => {
      const data: Reply = JSON.parse(event.data)
      if (data.type === 'error') {
        socket = undefined
        resetRoom(data.message)
        if (data.code === 'room') {
          room = undefined
          url.searchParams.delete('room')
          history.replaceState(null, '', url)
          button.textContent = '创建好友房间'
        }
        if (data.code === 'version') button.disabled = true
      } else if (data.type === 'joined') {
        room = data.room
        resume = data.resume
        id = data.id
        disconnectAt = 0
        playing = true
        url.searchParams.set('room', room)
        history.replaceState(null, '', url)
        sessionStorage.setItem(`gaoxin:${room}`, resume)
        name.blur()
        log.replaceChildren()
        data.chat.forEach(addLine)
        $('#entry').hidden = true
        $('#hud').hidden = false
        $('#notice').textContent = ''
      } else if (data.type === 'snapshot') {
        latest = data.players
        mission = data.mission
        redraw()
      } else if (data.type === 'clue') {
        clue.textContent = '录音里的顺序是 ' + data.symbols.join(' → ')
        clue.hidden = false
      } else if (data.type === 'chat') {
        addLine(data.line)
        if (data.line.playerId === id && cleanText(message.value, 160) === data.line.text) {
          message.value = ''
          message.blur()
        }
        bubbles.set(data.line.playerId, { text: data.line.text, until: performance.now() + 4200 })
      } else if (data.type === 'notice') notice(data.message)
    }
    current.onclose = event => {
      if (current !== socket) return
      release()
      if (event.code === 4001) {
        resetRoom('此会话已在另一个窗口打开。')
      } else if (resume && Date.now() - (disconnectAt ||= Date.now()) < 88_000) {
        $('#notice').textContent = '连接断开，正在恢复…'
        reconnect = window.setTimeout(connect, 1500)
      } else resetRoom('连接已断开，请重新加入。')
    }
  }
  join.onsubmit = event => { event.preventDefault(); connect() }
  $('#copy').onclick = async () => {
    try { await navigator.clipboard.writeText(url.href); notice('邀请链接已复制。') }
    catch { notice('请从地址栏复制邀请链接。') }
  }
  $('#leave').onclick = () => {
    playing = false
    window.clearTimeout(reconnect)
    send({ type: 'leave' })
    if (room) sessionStorage.removeItem(`gaoxin:${room}`)
  }
  $<HTMLFormElement>('#chat').onsubmit = event => {
    event.preventDefault()
    const text = cleanText(message.value, 160)
    if (!text || socket?.readyState !== WebSocket.OPEN) return
    if (performance.now() - chatSentAt < 700) return notice('等一会儿再发消息。')
    chatSentAt = performance.now()
    send({ type: 'chat', text })
  }
  window.addEventListener('keydown', event => {
    if (!playing || event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
    const focused = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('button, a, summary') : null
    const dir = directions[event.key.length === 1 ? event.key.toLowerCase() : event.key]
    if (dir) {
      event.preventDefault()
      focused?.blur()
      if (!keys.includes(dir)) { keys.push(dir); input() }
    } else if (event.key === 'Enter' && !focused) {
      event.preventDefault()
      const chat = $<HTMLDetailsElement>('.chat')
      chat.open = true
      message.focus()
    } else if (event.key.toLowerCase() === 'e' && !reader.hidden && !event.repeat) read()
  })
  window.addEventListener('keyup', event => {
    const dir = directions[event.key.length === 1 ? event.key.toLowerCase() : event.key]
    const i = keys.indexOf(dir)
    if (i >= 0) { keys.splice(i, 1); input() }
  })
  window.addEventListener('blur', release)
  message.addEventListener('focus', release)
  window.setInterval(() => {
    if (keys.length) input()
    for (const [player, bubble] of bubbles) if (bubble.until <= performance.now()) bubbles.delete(player)
  }, 150)
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-dir]')) {
    b.onpointerdown = event => {
      event.preventDefault()
      b.setPointerCapture(event.pointerId)
      keys.length = 0
      keys.push(b.dataset.dir as Dir)
      input()
    }
    b.onlostpointercapture = release
    b.onclick = event => {
      if (event.detail !== 0 || keys.length) return
      send({ type: 'input', direction: b.dataset.dir as Dir })
      window.setTimeout(input, 120)
    }
  }
} catch (error) {
  $('#join-status').textContent = '地图加载失败，请刷新页面重试。'
  throw error
}
