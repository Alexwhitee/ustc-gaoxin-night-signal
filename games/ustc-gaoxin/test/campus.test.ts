import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { decodeRawChunk, Game, RuleLibrary, type Engine } from '@openworld/engine'
import { compileProject } from '@openworld/format/src/node.ts'
import { cast } from '@openworld/modules'
import { clientGameOf } from '@openworld/runtime/src/bundle.ts'
import layout from '../room-map.json'
import { steps, type Point } from '../web/protocol.ts'

const compiled = compileProject(fileURLToPath(new URL('..', import.meta.url)))
const { bundle, index } = compiled
const maps = compiled.chunks.map(chunk => decodeRawChunk(chunk, bundle.terrainChars))
const id = 'midnight-broadcast'
const use = (eng: Engine, x: number, y: number) => {
  const plan = eng.controls.planFor('hands', { x, y })
  expect(plan).toBeDefined()
  return eng.controls.run(plan!)
}
const stand = (eng: Engine, map: string, x: number, y: number) =>
  eng.author(() => eng.teleport(eng.world.player, { map, x, y }))

describe('Gaoxin campus content', () => {
  it('compiles and reaches the four gates, landmarks, and puzzle stations on foot', () => {
    expect(compiled.problems).toEqual([])
    const world = Game.create(index, bundle.ontology, new RuleLibrary(bundle.rules))
    for (const chunk of maps) world.loadChunk(chunk)
    const { engine: { world: w } } = world
    const queue: Point[] = [[index.start.x, index.start.y]]
    const seen = new Set([queue[0].join(',')])
    for (let i = 0; i < queue.length; i++) {
      const [x, y] = queue[i]
      for (const [dx, dy] of Object.values(steps)) {
        const next: Point = [x + dx, y + dy]
        const key = next.join(',')
        if (!seen.has(key) && w.walkable('campus', ...next, 'player')) {
          seen.add(key)
          queue.push(next)
        }
      }
    }
    for (const landmark of layout.landmarks) expect(seen.has([landmark.x, landmark.y].join(',')), landmark.label).toBe(true)
    for (const point of [...layout.starts, ...layout.pads, layout.reader, layout.console]) expect(seen.has(point.join(','))).toBe(true)
    expect(w.walkable('campus', 40, 54, 'player')).toBe(false)
    expect(w.walkable('campus', 46, 63, 'player')).toBe(false)
  })

  it('delivers the native quest, active skill and one saved reward', () => {
    const game = Game.create(index, bundle.ontology, new RuleLibrary(bundle.rules))
    for (const chunk of maps) game.loadChunk(chunk)
    const eng = game.engine
    for (const skill of clientGameOf(bundle, 'http://localhost/game/bundle.json').skills.all) eng.skills.set(skill.id, skill)
    const w = eng.world
    expect(eng.movePlayer('left')).toBe(true)
    for (let i = 0; i < 15; i++) eng.tick()
    expect(eng.movePlayer('down')).toBe(true)
    expect(w.posOf(w.player)).toMatchObject({ map: 'radio' })
    stand(eng, 'radio', 7, 4)
    use(eng, 7, 3)
    expect(eng.quests.stage(id)).toBe(10)
    stand(eng, 'campus', 49, 59)
    use(eng, 48, 59)
    expect(eng.quests.stage(id)).toBe(20)
    stand(eng, 'campus', 43, 53)
    use(eng, 43, 52)
    expect(eng.quests.stage(id)).toBe(30)
    stand(eng, 'radio', 7, 4)
    use(eng, 7, 3)
    expect(eng.quests.stage(id)).toBe(40)
    expect(w.hasTag(w.player, 'skill:signal-pulse')).toBe(true)
    stand(eng, 'campus', 41, 48)
    use(eng, 41, 47)
    expect([...w.ofType('actor/creature/echo')]).toHaveLength(1)
    expect(cast(eng, 0)).toBe(true)
    for (let i = 0; i < 150 && eng.quests.stage(id) < 50; i++) {
      eng.tick()
      cast(eng, 0)
    }
    expect(eng.quests.stage(id)).toBe(50)
    stand(eng, 'radio', 7, 4)
    use(eng, 7, 3)
    use(eng, 7, 3)
    expect(eng.quests.stage(id)).toBe(100)
    const restored = Game.load(game.save(), index, bundle.ontology, new RuleLibrary(bundle.rules))
    for (const chunk of maps) restored.loadChunk(chunk)
    expect(restored.engine.quests.stage(id)).toBe(100)
    expect([...restored.engine.controls.carried().values()].flat().filter(item => item.type === 'item/campus/pin')).toHaveLength(1)
  })
})
