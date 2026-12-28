import { defineConfig } from '@playwright/test';

// Smoke tests against the built app. Run `npm run build` first.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:5182',
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block', // (offline.spec.ts turns them on)
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  webServer: { command: 'npx vite preview --port 5182 --strictPort', url: 'http://localhost:5182', reuseExistingServer: false },
});
