import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'e2e',
  webServer: { command: 'BASE_PATH=/ npm run build && BASE_PATH=/ npm run preview', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 120000 },
  use: {
    baseURL: 'http://localhost:4173',
    permissions: ['microphone'],
    actionTimeout: 10000,
    launchOptions: { executablePath: process.env.PW_CHROMIUM, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
});
