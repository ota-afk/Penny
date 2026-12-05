import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // One .env at the repo root for backend and frontend (VITE_USE_MOCK lives there).
  envDir: '..',
  server: {
    // mock.ts imports backend/app/data/seed.json, which sits outside frontend/.
    fs: { allow: ['..'] },
    // In dev, the backend runs on :8000; send API calls there.
    proxy: { '/api': 'http://localhost:8000', '/twilio': 'http://localhost:8000', '/uploads': 'http://localhost:8000' },
  },
})
