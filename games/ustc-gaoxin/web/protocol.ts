import type { Dir } from '@openworld/engine'

export const steps = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } satisfies Record<Dir, [number, number]>
export const symbols = ['△', '○', '□'] as const
export type Signal = typeof symbols[number]
export type Point = readonly [number, number]

export const cleanText = (text: unknown, max: number): string =>
  typeof text === 'string' ? [...text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()].slice(0, max).join('') : ''

export interface PlayerView {
  id: string
  name: string
  x: number
  y: number
  facing: Dir
  outfit: number
}

export interface ChatLine {
  playerId: string
  name: string
  text: string
}

export interface Mission {
  stage: 0 | 1 | 2
  pads: boolean[]
  hold: number
  signals: number
  reading: boolean
}

export type Request =
  | { type: 'join'; version: string; room?: string; name: string; resume?: string }
  | { type: 'input'; direction: Dir | null }
  | { type: 'interact'; target: 'reader' }
  | { type: 'interact'; target: 'console'; symbol: Signal }
  | { type: 'chat'; text: string }
  | { type: 'leave' }

export type Reply =
  | { type: 'joined'; room: string; id: string; resume: string; chat: ChatLine[] }
  | { type: 'snapshot'; players: PlayerView[]; mission: Mission }
  | { type: 'clue'; symbols: Signal[] }
  | { type: 'chat'; line: ChatLine }
  | { type: 'notice'; message: string }
  | { type: 'error'; code: 'version' | 'room' | 'full' | 'resume' | 'join'; message: string }
