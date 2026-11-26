import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { compileProject, writeCompiled } from '@openworld/format/src/node.ts'
import '@openworld/modules'
import { build } from 'vite'

const root = fileURLToPath(new URL('../',import.meta.url))
const compiled = compileProject(root)
for (const problem of compiled.problems) console.log(problem.level,problem.message)
if (compiled.problems.some(problem=>problem.level==='error')) process.exit(1)

await build({configFile:join(root,'vite.life.config.ts')})
const out=join(root,'life-dist/game')
writeCompiled(out,compiled)
cpSync(join(root,'../starter/assets'),join(out,'assets'),{recursive:true})
cpSync(join(root,'assets'),join(out,'assets'),{recursive:true})
