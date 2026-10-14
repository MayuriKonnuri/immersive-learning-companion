import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    react()
  ],
  server: {
    port: 3000,
    host: true,
    open: false,
    // Send /api/... to the Express backend so the frontend never hardcodes its address.
    proxy: {
      '/api': 'http://localhost:5000'
    }
  },
  assetsInclude: ['**/*.glb', '**/*.gltf']
})
