import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util', '@imgly/background-removal'] },
  build: {
    chunkSizeWarningLimit: 1500,
    sourcemap: false,
    rollupOptions: { input: { main: 'index.html', lq: 'lontra-quartzo-x7k2.html' } },
  },
})
