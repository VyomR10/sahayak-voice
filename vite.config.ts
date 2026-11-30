import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Sahayak Voice must serve on port 3000 inside Docker and locally,
// bound to all interfaces so the judges' `docker compose up` can reach it.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 3000,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
  },
})
