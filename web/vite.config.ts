import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Keep light-dark() as written: the compiled fallback breaks nested dark areas.
  build: { cssTarget: 'chrome123' },
})
