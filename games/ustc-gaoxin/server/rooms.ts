import { randomBytes, randomInt } from 'node:crypto'
import type { Dir, MapData } from '@openworld/engine'
import { WebSocket } from 'ws'
import { cleanText, steps, symbols, type ChatLine, type PlayerView, type Point, type Reply, type Signal } from '../web/protocol.ts'

export const ROOM_TICK_MS = 50
export const RESUME_MS = 90_000
const MAX_PLAYERS = 6
const MAX_ROOMS = 64
const HOLD_TICKS = 3_000 / ROOM_TICK_MS
const CHAT_BACKLOG = 30
const roomPattern = /^[0-9a-f]{32}$/
const tokenPattern = /^[0-9a-f]{48}$/
const send = (socket: WebSocket, reply: Reply) => {
  if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 65_536) socket.send(JSON.stringify(reply))
}
const near = (player: PlayerView, [x, y]: Point) => Math.abs(player.x - x) + Math.abs(player.y - y) <= 1

interface Player {
  view: PlayerView
  socket?: WebSocket
  until: number
  direction: Dir | null
  inputAt: number
  moveAt: number
  chatAt: number
}

interface Room {
  key: string
  players: Map<string, Player>
  stage: 0 | 1 | 2
  hold: number
  order: Signal[]
  signals: number
  reader?: string
  operator?: string
  chat: ChatLine[]
}

export interface RoomMap {
  map: MapData
  solids: ReadonlySet<string>
  starts: Point[]
  pads: Point[]
  reader: Point
  console: Point
  version: string
}

function shuffle(): Signal[] {
  const order: Signal[] = [...symbols]
  for (let i = order.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

export function createCampusRooms(data: RoomMap, time = Date.now) {
  const rooms = new Map<string, Room>()
  const canWalk = (x: number, y: number) =>
    x >= 0 && x < data.map.width && y >= 0 && y < data.map.height &&
    !data.solids.has(data.map.terrain[y * data.map.width + x]) &&
    !data.map.portals.some(p => p.x === x && p.y === y)
  function step(player: Player, now: number) {
    const { view, direction } = player
    if (!direction || now - player.inputAt >= 450 || now < player.moveAt) return
    const [dx, dy] = steps[direction]
    const x = view.x + dx
    const y = view.y + dy
    view.facing = direction
    if (canWalk(x, y)) { view.x = x; view.y = y }
    player.moveAt = now + 150
  }
  const broadcast = (room: Room, reply: Reply) => {
    for (const member of room.players.values()) if (member.socket) send(member.socket, reply)
  }
  const readerOf = (room: Room) =>
    [...room.players.values()].find(member => member.view.id === room.reader && near(member.view, data.reader))

  function attach(socket: WebSocket) {
    let room: Room | undefined
    let player: Player | undefined
    let token = ''
    let allowance = 24
    let last = time()
    const close = (code: 'version' | 'room' | 'full' | 'resume' | 'join', message: string) => {
      send(socket, { type: 'error', code, message })
      socket.close(4000)
    }
    const timeout = setTimeout(() => close('join', '加入超时，请重试。'), 5000)
    socket.on('error', () => {})
    socket.on('close', () => {
      clearTimeout(timeout)
      if (player?.socket !== socket) return
      player.socket = undefined
      player.direction = null
      player.until = time() + RESUME_MS
    })
    socket.on('message', (raw, binary) => {
      const now = time()
      allowance = Math.min(24, allowance + Math.max(0, now - last) * 0.02)
      last = now
      if (--allowance < 0 || binary) return
      let msg: Record<string, unknown>
      try { msg = JSON.parse(raw.toString()) } catch { return }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return
      if (!player || !room) {
        if (msg.type !== 'join') return
        if (msg.version !== data.version) return close('version', '地图已更新，请刷新页面。')
        if (typeof msg.room === 'string' && roomPattern.test(msg.room)) room = rooms.get(msg.room)
        if (msg.room !== undefined && !room) return close('room', '房间已关闭或链接有误。请创建一个新房间。')
        if (!room) {
          if (rooms.size >= MAX_ROOMS) return close('full', '服务器暂时满员。')
          const key = randomBytes(16).toString('hex')
          room = { key, players: new Map(), stage: 0, hold: 0, order: shuffle(), signals: 0, chat: [] }
          rooms.set(key, room)
        }
        if (typeof msg.resume === 'string') {
          token = msg.resume
          const existing = tokenPattern.test(token) ? room.players.get(token) : undefined
          if (!existing || (!existing.socket && existing.until < now)) return close('resume', '重连时间已过，请重新加入。')
          const previous = existing.socket
          existing.socket = socket
          existing.direction = null
          previous?.close(4001)
          player = existing
        } else {
          if (room.players.size >= MAX_PLAYERS) return close('full', '房间已满，最多 6 人。')
          const outfit = [0, 1, 2, 3, 4, 5].find(i => ![...room!.players.values()].some(p => p.view.outfit === i))!
          const [x, y] = data.starts[outfit % data.starts.length]
          token = randomBytes(24).toString('hex')
          const id = randomBytes(8).toString('hex')
          const name = cleanText(msg.name, 18) || '同学 ' + id.slice(-4)
          player = { view: { id, name, x, y, facing: 'left', outfit }, socket, until: 0, direction: null, inputAt: 0, moveAt: 0, chatAt: -Infinity }
          room.players.set(token, player)
        }
        clearTimeout(timeout)
        send(socket, { type: 'joined', room: room.key, id: player.view.id, resume: token, chat: room.chat })
        return
      }
      if (player.socket !== socket) return
      switch (msg.type) {
        case 'input': {
          if (msg.direction !== null && (typeof msg.direction !== 'string' || !Object.hasOwn(steps, msg.direction))) return
          const changed = player.direction !== msg.direction
          player.direction = msg.direction as Dir | null
          player.inputAt = now
          if (changed) step(player, now)
          break
        }
        case 'chat': {
          if (now - player.chatAt < 700) return send(socket, { type: 'notice', message: '等一会儿再发消息。' })
          const text = cleanText(msg.text, 160)
          if (!text) return
          player.chatAt = now
          const line = { playerId: player.view.id, name: player.view.name, text }
          room.chat.push(line)
          if (room.chat.length > CHAT_BACKLOG) room.chat.shift()
          broadcast(room, { type: 'chat', line })
          break
        }
        case 'interact': {
          if (room.stage !== 1) return
          if (msg.target === 'reader' && near(player.view, data.reader)) {
            if (room.reader !== player.view.id) {
              room.reader = player.view.id
              room.operator = undefined
              room.signals = 0
            }
            send(socket, { type: 'clue', symbols: room.order })
          } else if (msg.target === 'console' && near(player.view, data.console) &&
            symbols.includes(msg.symbol as Signal) && readerOf(room)?.socket && room.reader !== player.view.id) {
            if (room.operator !== player.view.id) {
              room.operator = player.view.id
              room.signals = 0
            }
            if (msg.symbol === room.order[room.signals]) {
              room.signals++
              if (room.signals === symbols.length) room.stage = 2
            } else {
              room.signals = 0
              send(socket, { type: 'notice', message: '频率不对，请从第一个符号重新输入。' })
            }
          }
          break
        }
        case 'leave':
          room.players.delete(token)
          player.socket = undefined
          socket.close(1000)
      }
    })
  }

  function tick() {
    const now = time()
    for (const room of rooms.values()) {
      const online: PlayerView[] = []
      for (const [token, player] of room.players) {
        if (!player.socket) {
          if (player.until <= now) room.players.delete(token)
          continue
        }
        step(player, now)
        online.push(player.view)
      }
      if (!room.players.size) { rooms.delete(room.key); continue }
      const pads = data.pads.map(([x, y]) => online.some(p => p.x === x && p.y === y))
      if (room.stage === 0) {
        room.hold = pads.every(Boolean) ? room.hold + 1 : 0
        if (room.hold >= HOLD_TICKS) room.stage = 1
      }
      const reader = room.stage === 1 ? readerOf(room) : undefined
      if (room.stage === 1 && !reader) {
        room.reader = undefined
        room.operator = undefined
        room.signals = 0
      }
      if (online.length) broadcast(room, {
        type: 'snapshot', players: online, mission: {
          stage: room.stage, pads, reading: Boolean(reader?.socket),
          hold: Math.min(3, room.hold * ROOM_TICK_MS / 1000), signals: room.signals,
        },
      })
    }
  }

  return { attach, tick }
}
