import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Beim Entwickeln gehen /api und /auth an "wrangler dev" (Port 8787)
export default defineConfig({
  plugins: [react()],
  base: '/',
  server: { proxy: { '/api': 'http://localhost:8787', '/auth': 'http://localhost:8787' } },
})
