import { canWalk, reachable } from '../life/geometry.ts'

export const gap = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)
export const bearing = (a,b) => Math.atan2(a.x-b.x,b.y-a.y)
export function clearLine(a,b) {
  const count = Math.max(1,Math.ceil(gap(a,b)/.23))
  for (let i=1;i<=count;i++) {
    if (!canWalk(a.scene,a.x+(b.x-a.x)*i/count,a.y+(b.y-a.y)*i/count)) return false
  }
  return true
}

export function route(from,to,reach = 1.9) {
  if (from.scene!==to.scene) throw new Error('Route must stay inside its scene')
  const step = from.scene==='campus' ? .24 : .55
  const near = p => gap(p,to)<=reach && reachable(p,to,reach)
  if (near(from)) return []
  const goal = (x,y) => ({scene:from.scene,x,y})
  const x0 = from.x, y0 = from.y
  const start = {i:0,j:0,g:0,score:gap(from,to),point:from}
  const queue = [start]
  const visited = new Map([['0,0',0]])
  for (let n=0;queue.length&&n<50_000;n++) {
    const node = queue.pop()
    if (near(node.point)) {
      const steps = []
      for (let item=node;item.parent;item=item.parent) steps.unshift(item.point)
      const compact = []
      let prior = from
      for (let i=0; i<steps.length; i++) {
        if (i+1===steps.length || !clearLine(prior,steps[i+1])) {
          compact.push(steps[i])
          prior = steps[i]
        }
      }
      return compact
    }
    for (const [di,dj] of [[0,1],[1,0],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]) {
      const i=node.i+di,j=node.j+dj,key=i+','+j
      const g=node.g+step*Math.hypot(di,dj)
      if ((visited.get(key)??Infinity)<=g) continue
      const point=goal(x0+i*step,y0+j*step)
      if (!clearLine(node.point,point)) continue
      visited.set(key,g)
      const entry={i,j,g,point,score:g+1.08*gap(point,to),parent:node}
      let low=0,high=queue.length
      while(low<high) {
        const mid=(low+high)>>1
        if (entry.score<queue[mid].score) low=mid+1
        else high=mid
      }
      queue.splice(low,0,entry)
    }
  }
  throw new Error(`No walking route in ${from.scene} (${from.x},${from.y}) toward (${to.x},${to.y})`)
}
