import { doors, insideDoor, map, residency, stations, type CampusTime, type Point, type Pose, type Recommendations, type Scene } from './content.ts'

const radius = .38
const solids = new Set(['X','~','V'])
function walkableTile(x: number,y: number) {
  const cell = map.rows[Math.floor(y+.5)]?.[Math.floor(x+.5)]
  return cell !== undefined && !solids.has(cell)
}
export const furniture = {
  dorm: [[-5.5, 1.75, 1.35, 2.6], [5.45, 1.4, 1.35, 2.9], [-4.8, 5.3, 3.5, 1.2]],
  canteen: [[0, 6.38, 10.4, 1.3], [-3.7,-2,1.5,2.4],[3.7,-2,1.5,2.4],[-3.7,2.3,1.5,2.4],[3.7,2.3,1.5,2.4]],
  library: [[0, 6.5, 4.8, 1], [-5.65,.7,1.1,3.5], [5.7, -2.9,1.1,2.4], [5.7,4.6,1.1,2.35]],
  lab: [[-5.72,3.1,1.25,2.9], [5.55,1,1.5,4.7], [0,7.12,4.6,0.9]],
} as const

export function canWalk(scene: Scene, x: number, y: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  if (scene !== 'campus') {
    return Math.abs(x) <= 6.65 && Math.abs(y) <= 7.85 && !furniture[scene].some(([a,b,w,h]) =>
      Math.max(0, Math.abs(x-a)-w/2)**2 + Math.max(0, Math.abs(y-b)-h/2)**2 < radius**2)
  }
  const foot = .25
  return walkableTile(x-foot,-y-foot) && walkableTile(x-foot,-y+foot)
    && walkableTile(x+foot,-y-foot) && walkableTile(x+foot,-y+foot)
}

export const speed = (scene: Scene) => scene==='campus' ? 6 : 4.5

export type Motion = { forward: number; side: number; yaw: number }
export function move(p: Pose, input: Motion, seconds: number) {
  p.yaw = input.yaw
  const size = Math.hypot(input.forward, input.side)
  if (size < 0.01) return
  const by = Math.min(seconds, .05)*speed(p.scene)/Math.max(1,size)
  const dx = input.side*by
  const dy = input.forward*by
  const steps = Math.max(1, Math.ceil(Math.hypot(dx,dy) / (radius / 2)))
  for (let i=0;i<steps;i++) {
    if (canWalk(p.scene,p.x+dx/steps,p.y)) p.x += dx/steps
    if (canWalk(p.scene,p.x,p.y+dy/steps)) p.y += dy/steps
  }
}
export function distance(a: Point, b: Point) { return a.scene === b.scene ? Math.hypot(a.x-b.x,a.y-b.y) : Infinity }
export const interactionReach = (scene: Scene) => scene==='campus' ? 1.7 : 2.8
export function reachable(a: Point, b: Point, reach = interactionReach(a.scene)) {
  const n = distance(a,b)
  if (n > reach) return false
  for (let d=.42;d<n-.68;d+=.48) if (!canWalk(a.scene,a.x+(b.x-a.x)*d/n,a.y+(b.y-a.y)*d/n)) return false
  return true
}

export function residentPose(index: number, t: CampusTime, now: number, recommendations: Recommendations) {
  const point = residency(index,t,recommendations)
  if (point.scene==='canteen' || index===7) return point
  const phase = now/1700+index*1.17
  const x = point.x+Math.sin(phase)*.58
  const y = point.y+Math.cos(phase)*.45
  return canWalk(point.scene,x,y) ? {...point,x,y,yaw:Math.atan2(-Math.cos(phase),-Math.sin(phase))} : point
}

export type Door = keyof typeof doors
export type Target = { kind: 'door'; id: Door | 'exit'; point: Point } |
  { kind: 'station'; id: keyof typeof stations; point: Point }
export function targets(scene: Scene): Target[] {
  const items: Target[] = Object.entries(stations).filter(([,p]) => p.scene === scene)
    .map(([id,p]) => ({kind:'station',id:id as keyof typeof stations,point:p}))
  if (scene === 'campus') {
    for (const [id,p] of Object.entries(doors)) items.push({kind:'door',id:id as Door,point:p})
  } else items.push({kind:'door',id:'exit',point:{scene,...insideDoor}})
  return items
}
