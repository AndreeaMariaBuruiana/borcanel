import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'Borcănel',
        short_name: 'Borcănel',
        description: 'Fiecare leu care intră, împărțit pe borcane.',
        lang: 'ro',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        background_color: '#12131f',
        theme_color: '#1a1c2c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
  server: { host: true },
  test: { include: ['src/**/*.test.ts'] },
})
