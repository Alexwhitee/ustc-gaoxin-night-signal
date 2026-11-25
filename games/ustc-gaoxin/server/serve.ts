import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { decodeRawMap, type RawChunk } from '@openworld/engine'
import { sendFile } from '@openworld/format/src/serve.ts'
import { WebSocketServer, type WebSocket } from 'ws'
import { createCampusRooms, ROOM_TICK_MS } from './rooms.ts'
import type { Point } from '../web/protocol.ts'

const root = fileURLToPath(new URL('../dist', import.meta.url))
function json<T>(path: string): T {
  return JSON.parse(readFileSync(`${root}/${path}`, 'utf8'))
}
const roomMap = json<{ version: string; pads: Point[]; reader: Point; console: Point; starts: Point[]; solids: string[] }>('room-map.json')
const { map } = json<RawChunk>('game/world/maps/campus.json')
const { terrainChars } = json<{ terrainChars: Record<string, string> }>('game/bundle.json')
const rooms = createCampusRooms({ ...roomMap, map: decodeRawMap(map, terrainChars), solids: new Set(roomMap.solids) })
const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false })
const heartbeat = new WeakSet<WebSocket>()
const origin = process.env.GAOXIN_ORIGIN
const server = createServer((req, res) => {
  const pathname = req.url?.split('?')[0] ?? '/'
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Security-Policy', "script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'")
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  if (pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify({ version: roomMap.version }))
    return
  }
  try {
    sendFile(root, pathname === '/' ? 'index.html' : pathname, res)
  } catch {
    res.writeHead(400).end()
  }
})
server.on('upgrade', (req, socket, head) => {
  let allowed = false
  try {
    const requested = new URL(req.headers.origin ?? '')
    allowed = origin ? requested.origin === origin : requested.host === req.headers.host && (
      requested.protocol === 'https:' || (requested.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(requested.hostname))
    )
  } catch { /* browsers supply a valid origin */ }
  if (req.url !== '/socket' || !allowed || wss.clients.size >= 256) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  wss.handleUpgrade(req, socket, head, client => {
    heartbeat.add(client)
    client.on('pong', () => heartbeat.add(client))
    rooms.attach(client)
  })
})
const tick = setInterval(rooms.tick, ROOM_TICK_MS)
const ping = setInterval(() => {
  for (const client of wss.clients) {
    if (!heartbeat.delete(client)) client.terminate()
    else client.ping()
  }
}, 15_000)
function stop() {
  clearInterval(tick)
  clearInterval(ping)
  for (const client of wss.clients) client.terminate()
  wss.close()
  server.close()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
const host = process.env.GAOXIN_HOST ?? '127.0.0.1'
const port = Number(process.env.GAOXIN_PORT ?? 4180)
server.listen(port, host, () => console.log(`Gaoxin campus at http://${host}:${port}`))
