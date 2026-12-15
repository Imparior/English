import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const version = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

export default defineConfig({
  base: process.env.BASE_PATH ?? '/English/',
  resolve: { alias: { 'voice-analyzer': fileURLToPath(new URL('./packages/voice-analyzer/src/index.ts', import.meta.url)) } },
  define: { __APP_VERSION__: JSON.stringify(version) },
  worker: { format: 'es' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'English Trainer', short_name: 'English', lang: 'ru',
        display: 'standalone', background_color: '#1c1b1a', theme_color: '#1c1b1a',
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2}'] },
    }),
  ],
  test: { include: ['src/**/*.test.ts', 'packages/*/test/**/*.test.ts'] },
});
