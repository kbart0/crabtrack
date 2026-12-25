import { createRequire } from 'node:module'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const require = createRequire(import.meta.url)
const reactVersion = require('react/package.json').version as string
const viteVersion = require('vite/package.json').version as string

export default defineConfig({
  plugins: [react()],
  define: {
    __REACT_VERSION__: JSON.stringify(reactVersion),
    __VITE_VERSION__: JSON.stringify(viteVersion),
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8000',
      '/health': 'http://localhost:8000'
    }
  },
  build: {
    outDir: 'dist'
  }
})
