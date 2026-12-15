import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: process.env.BASE_PATH ?? '/English/',
  resolve: { alias: { 'voice-analyzer': fileURLToPath(new URL('./packages/voice-analyzer/src/index.ts', import.meta.url)) } },
  worker: { format: 'es' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'English Trainer', short_name: 'English', lang: 'ru',
        display: 'standalone', background_color: '#1c1b1a', theme_color: '#1c1b1a',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg}'] },
    }),
  ],
  test: { include: ['src/**/*.test.ts', 'packages/*/test/**/*.test.ts'] },
});
