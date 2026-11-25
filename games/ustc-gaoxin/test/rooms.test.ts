import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { decodeRawMap } from '@openworld/engine'
import type { WebSocket } from 'ws'
import { createCampusRooms, RESUME_MS, ROOM_TICK_MS } from '../server/rooms.ts'
import type { Reply, Request } from '../web/protocol.ts'

class Socket extends EventEmitter {
  readyState = 1
  bufferedAmount = 0
  out: Reply[] = []
  send(value: string) { this.out.push(JSON.parse(value)) }
  close() {
    this.readyState = 3
    this.emit('close')
  }
  receive(value: Partial<Request> | object) {
    this.emit('message', Buffer.from(JSON.stringify(value)), false)
  }
  latest<K extends Reply['type']>(type: K): Extract<Reply, { type: K }> {
    const found = this.out.slice().reverse().find(reply => reply.type === type)
    if (!found) throw new Error('Missing response: ' + type)
    return found as Extract<Reply, { type: K }>
  }
}

function fixture() {
  const data = { map: decodeRawMap({
    id: 'campus', name: 'Campus', kind: 'outdoor', width: 7, height: 4,
    rows: ['..~....', '.......', '.......', '.......'], portals: [],
  }, { '.': 'grass', '~': 'water' }),
    solids: new Set(['water']), starts: [[0, 0], [1, 0]] as const,
    pads: [[0, 0], [1, 0]] as const, reader: [1, 1] as const, console: [3, 1] as const, version: 'test',
  }
  let now = 1000
  const rooms = createCampusRooms({ ...data, starts: [...data.starts], pads: [...data.pads] }, () => now)
  const tick = (count = 1) => { for (let i = 0; i < count; i++) { now += ROOM_TICK_MS; rooms.tick() } }
  function join(room?: string, resume?: string, version = 'test') {
    const s = new Socket()
    rooms.attach(s as unknown as WebSocket)
    s.receive({ type: 'join', name: '同学', version, room, resume })
    tick()
    return s
  }
  const move = (s: Socket, direction: 'up' | 'down' | 'left' | 'right') => {
    s.receive({ type: 'input', direction })
    tick(2)
    s.receive({ type: 'input', direction: null })
    tick(2)
  }
  return { join, tick, move }
}

describe('campus rooms', () => {
  it('keeps rooms private, ignores client coordinates and restores a reserved session', () => {
    const { join, tick, move } = fixture()
    const a = join()
    const { room, resume, id } = a.latest('joined')
    const b = join(room)
    const c = join()
    a.receive({ type: 'chat', text: '<b>你好</b>' })
    expect(b.latest('chat').line.text).toBe('<b>你好</b>')
    expect(c.out.some(reply => reply.type === 'chat')).toBe(false)
    b.receive({ type: 'input', direction: 'right', x: 9999, y: 9999 })
    tick()
    expect(b.latest('snapshot').players[1]).toMatchObject({ x: 1, y: 0 })
    move(a, 'down')
    a.close()
    tick()
    expect(b.latest('snapshot').players).toHaveLength(1)
    const returned = join(room, resume)
    expect(returned.latest('joined')).toMatchObject({ room, id })
    expect(returned.latest('snapshot').players[0]).toMatchObject({ id, x: 0, y: 1 })
    expect(join(room, undefined, 'old').latest('error').code).toBe('version')
    expect(join('f'.repeat(32)).latest('error').code).toBe('room')
    returned.close()
    tick(RESUME_MS / ROOM_TICK_MS)
    expect(join(room, resume).latest('error').code).toBe('resume')
  })

  it('requires two occupied pads and two roles to complete the shared mission once', () => {
    const { join, tick, move } = fixture()
    const a = join()
    const b = join(a.latest('joined').room)
    tick(58)
    expect(a.latest('snapshot').mission.stage).toBe(0)
    tick(2)
    expect(a.latest('snapshot').mission.stage).toBe(1)
    a.receive({ type: 'interact', target: 'console', symbol: '△' })
    tick()
    expect(a.latest('snapshot').mission.signals).toBe(0)
    a.receive({ type: 'interact', target: 'reader' })
    expect(a.out.some(reply => reply.type === 'clue')).toBe(false)
    move(a, 'down')
    a.receive({ type: 'interact', target: 'reader' })
    const { symbols } = a.latest('clue')
    expect(b.out.some(reply => reply.type === 'clue')).toBe(false)
    move(b, 'down')
    move(b, 'right')
    move(b, 'right')
    b.receive({ type: 'interact', target: 'console', symbol: symbols[1] })
    tick()
    expect(b.latest('snapshot').mission.signals).toBe(0)
    b.receive({ type: 'interact', target: 'console', symbol: symbols[0] })
    const session = a.latest('joined')
    a.close()
    tick()
    expect(b.latest('snapshot').mission).toMatchObject({ signals: 1, reading: false })
    b.receive({ type: 'interact', target: 'console', symbol: symbols[1] })
    const reader = join(session.room, session.resume)
    expect(reader.latest('snapshot').mission).toMatchObject({ signals: 1, reading: true })
    for (const symbol of symbols.slice(1)) b.receive({ type: 'interact', target: 'console', symbol })
    b.receive({ type: 'interact', target: 'console', symbol: symbols[0] })
    tick()
    expect(reader.latest('snapshot').mission).toMatchObject({ stage: 2, signals: 3 })
    expect(b.latest('snapshot').mission).toMatchObject({ stage: 2, signals: 3 })
  })

  it('allows six players and rejects the seventh', () => {
    const { join } = fixture()
    const a = join()
    const { room } = a.latest('joined')
    for (let i = 1; i < 6; i++) join(room).latest('joined')
    expect(a.latest('snapshot').players).toHaveLength(6)
    expect(join(room).latest('error').code).toBe('full')
  })
})
