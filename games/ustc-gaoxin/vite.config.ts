import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  root: here('./web/'),
  base: './',
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    outDir: here('./dist/'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    rollupOptions: { input: { home: here('./web/index.html'), solo: here('./web/solo.html'), room: here('./web/room.html') } },
  },
})
