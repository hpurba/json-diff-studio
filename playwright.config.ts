import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/browser',
  workers: 2,
  fullyParallel: true,
  retries: 0,
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:4183',
    viewport: { width: 1440, height: 900 },
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --mode browser-test --port 4183 --strictPort',
    url: 'http://127.0.0.1:4183',
    reuseExistingServer: !process.env.CI,
  },
})
