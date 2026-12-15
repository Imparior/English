import { defineConfig } from '@playwright/test';
// PW_PORT lets parallel worktrees run their own preview server (default 4173).
const port = Number(process.env.PW_PORT ?? 4173);
export default defineConfig({
  testDir: 'e2e',
  webServer: { command: `BASE_PATH=/ npm run build && BASE_PATH=/ npx vite preview --port ${port}`, url: `http://localhost:${port}`, reuseExistingServer: true, timeout: 120000 },
  use: {
    baseURL: `http://localhost:${port}`,
    permissions: ['microphone'],
    actionTimeout: 10000,
    launchOptions: { executablePath: process.env.PW_CHROMIUM, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
  },
});
