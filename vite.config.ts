import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'
import { assistantPlugin } from './server/vite.js'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(), tailwindcss(),
    assistantPlugin({ ...loadEnv(mode, process.cwd(), ['GEMINI_', 'DEEPGRAM_']), ...process.env }),
  ],
  build: {
    // MapLibre GL is ~950 kB but is lazy-loaded only on the Neighbouring
    // Panchayats page, so it never affects first load.
    chunkSizeWarningLimit: 1000,
  },
}))
