import { scenes, type Scene, type StationId, type Subject } from './content.ts'
import type { Door, Motion } from './geometry.ts'

export const ROOM_PATTERN = /^[a-f0-9]{32}$/
export const TOKEN_PATTERN = /^[a-f0-9]{64}$/
export const cleanText = (value: unknown, limit: number) =>
  typeof value === 'string' ? Array.from(value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()).slice(0, limit).join('') : ''

export type Action =
  | { kind: 'door'; at: Door | 'exit' }
  | { kind: 'rest' }
  | { kind: 'meal'; choice: 'snack' | 'tray' }
  | { kind: 'eat'; at: StationId }
  | { kind: 'learn'; at: StationId; pair: number }
  | { kind: 'borrow'; subject: Subject }
  | { kind: 'sample'; at: StationId; partner?: boolean }
  | { kind: 'review'; at: StationId; pairs: string[]; answer: number }
  | { kind: 'publish' }
  | { kind: 'run' }
  | { kind: 'meet'; npc: number }
  | { kind: 'invite' | 'accept'; member: number }

export type Request =
  | { type: 'join'; version: number; name: string; resume?: string }
  | { type: 'move'; seq: number; input: Motion }
  | { type: 'act'; op: number; action: Action }
  | { type: 'chat'; scope: 'near' | 'team'; text: string }

export type Code = 'ok' | 'duplicate' | 'near' | 'closed' | 'rested' | 'wait' | 'snack' | 'tray' | 'eat' | 'noTray' |
  'needsFood' | 'learned' | 'badPair' | 'gear' | 'sampled' | 'sameRead' | 'noGear' | 'fullSamples' |
  'reviewed' | 'wrongAnswer' | 'needReview' | 'published' | 'already' | 'runStarted' | 'runFinished' |
  'met' | 'invited' | 'joinedTeam' | 'teamFull' | 'missingInvite' | 'retry' | 'rate' | 'partner' | 'activeProject'
export type Failure = 'version' | 'full' | 'room' | 'invalid' | 'unavailable'

export type Person = { seat: number; id: number; name: string; scene: Scene; team: number }
export type PoseRecord = { seat: number; x: number; y: number; yaw: number; moving: boolean; detailed: boolean }
export type Frame = { time: number; seq: number; scene: Scene; full: boolean; actors: PoseRecord[] }

const wireSize = 8
export function writeActor(packet: DataView, off: number, actor: PoseRecord) {
  packet.setUint8(off, actor.seat)
  packet.setUint8(off + 1, Number(actor.moving) + Number(actor.detailed)*2)
  packet.setInt16(off + 2, Math.round(actor.x * 50), true)
  packet.setInt16(off + 4, Math.round(actor.y * 50), true)
  packet.setInt16(off + 6, Math.round(actor.yaw * 10_000), true)
}
export function writeFrame(time: number, seq: number, scene: Scene, full: boolean, actors: PoseRecord[]) {
  const data = new ArrayBuffer(10 + actors.length * wireSize)
  const v = new DataView(data)
  v.setUint32(0, time, true)
  v.setUint32(4, seq, true)
  v.setUint8(8, scenes.indexOf(scene))
  v.setUint8(9, Number(full))
  actors.forEach((actor,i) => writeActor(v,10 + i*wireSize,actor))
  return data
}
export function readFrame(data: ArrayBuffer): Frame | undefined {
  if (data.byteLength < 18 || (data.byteLength - 10) % wireSize !== 0) return
  const v = new DataView(data)
  const scene = scenes[v.getUint8(8)]
  if (scene === undefined) return
  const actors: PoseRecord[] = []
  for (let i=10;i<data.byteLength;i+=wireSize) {
    const flags = v.getUint8(i + 1)
    actors.push({seat:v.getUint8(i),moving:!!(flags&1),detailed:!!(flags&2),
      x:v.getInt16(i+2,true)/50,y:v.getInt16(i+4,true)/50,yaw:v.getInt16(i+6,true)/10_000})
  }
  return {time:v.getUint32(0,true),seq:v.getUint32(4,true),scene,full:!!v.getUint8(9),actors}
}
