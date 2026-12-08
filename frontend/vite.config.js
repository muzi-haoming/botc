import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 开发时 /api 转发到后端；生产时由后端直接托管 dist
export default defineConfig({
  plugins: [react()],
  server: { host: true, proxy: { '/api': { target: 'http://127.0.0.1:8000', ws: true } } },
})
