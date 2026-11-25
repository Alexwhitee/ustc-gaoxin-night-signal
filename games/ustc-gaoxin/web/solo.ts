import { loadBundle } from '@openworld/runtime/src/bundle.ts'
import { useGame, useWorker } from '@openworld/runtime/src/game.ts'

const url = new URL(location.href)
url.searchParams.set('modder', 'off')
if (!url.searchParams.has('lang')) url.searchParams.set('lang', 'zh')
history.replaceState(null, '', url)
const english = url.searchParams.get('lang') === 'en'
if (english) document.title = 'Night Signal · USTC Gaoxin Campus'

const bundle = new URL('./game/bundle.json', location.href).href
try {
  useGame(await loadBundle(bundle))
  useWorker(() => new Worker(new URL('../../../packages/runtime/play/worker.ts', import.meta.url), { type: 'module', name: bundle }))
  await import('@openworld/runtime/src/main.ts')
} catch (error) {
  document.querySelector('#loadingText')!.textContent = english ? 'The campus failed to load. Refresh to try again.' : '校园加载失败，请刷新重试。'
  throw error
}
