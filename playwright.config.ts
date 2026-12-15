import { defineConfig } from '@playwright/test';
// PW_PORT lets two worktrees run their e2e at the same time (each builds its own dist and serves it on its own port).
const PORT = process.env.PW_PORT ?? '4173';
export default defineConfig({
  testDir: 'e2e',
  webServer: { command: `BASE_PATH=/ npm run build && BASE_PATH=/ npx vite preview --port ${PORT}`, url: `http://localhost:${PORT}`, reuseExistingServer: true, timeout: 120000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    permissions: ['microphone'],
    actionTimeout: 10000,
    launchOptions: { executablePath: process.env.PW_CHROMIUM, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
});
