import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Same-origin in development too, so the session and XSRF-TOKEN cookies behave as
    // they do in production (one container serving both). Backend: mvn spring-boot:run.
    proxy: {
      '/api': 'http://localhost:8080',
      '/actuator': 'http://localhost:8080',
    },
  },
  build: {
    sourcemap: false,
  },
})
