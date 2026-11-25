import { createHash } from 'node:crypto'
import { cpSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compileProject, writeCompiled } from '@openworld/format/src/node.ts'
import '@openworld/modules'
import { build } from 'vite'
import roomMap from '../room-map.json'

const root = fileURLToPath(new URL('..', import.meta.url))
const compiled = compileProject(root)
for (const p of compiled.problems) console.log(`${p.level} [${p.code}] ${p.file ?? ''}: ${p.message}`)
if (compiled.problems.some(p => p.level === 'error')) process.exit(1)

const out = join(root, 'dist')
await build({ configFile: join(root, 'vite.config.ts') })
writeCompiled(join(out, 'game'), compiled)
// The stock runtime assets are shipped with the editor's starter template.
cpSync(join(root, '../starter/assets'), join(out, 'game/assets'), { recursive: true })
cpSync(join(root, 'assets'), join(out, 'game/assets'), { recursive: true })
const outdoor = compiled.chunks.find(chunk => chunk.map.id === 'campus')!
const solids = [...new Set(['void', ...Object.values(compiled.bundle.ontology.terrains).filter(terrain => terrain.solid).map(terrain => terrain.id)])]
const version = createHash('sha256').update(JSON.stringify([outdoor.map, compiled.bundle.terrainChars, solids, roomMap])).digest('hex').slice(0, 16)
writeFileSync(join(out, 'room-map.json'), JSON.stringify({ ...roomMap, version, solids }))
console.log(`Gaoxin campus built in ${out}`)
