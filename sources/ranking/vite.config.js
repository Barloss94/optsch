import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig({
  plugins: [react()],
  base: '/optschranking/',
  build: {
    rollupOptions: {
      input: { main: resolve('index.html'), test2027: resolve('test-2027.html') },
    },
  },
})