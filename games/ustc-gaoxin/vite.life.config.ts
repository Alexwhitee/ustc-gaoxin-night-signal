import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url))
export default defineConfig({
  root: path('./web/'),
  base: './',
  build: {
    target: 'es2022',
    outDir: path('./life-dist/'),
    emptyOutDir: true,
    rollupOptions: {input: path('./web/life.html')},
  },
})
