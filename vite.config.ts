import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Borcănel',
        short_name: 'Borcănel',
        description: 'Fiecare leu care intră, împărțit pe borcane.',
        lang: 'ro',
        display: 'standalone',
        start_url: './',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
    }),
  ],
  server: { host: true },
  test: { include: ['src/**/*.test.ts'] },
})
