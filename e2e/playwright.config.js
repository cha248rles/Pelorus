import { defineConfig, devices } from '@playwright/test'

// Browser tests for the whole stack: React app → FastAPI → MySQL, with sign-in
// through the Firebase Auth emulator. Start the stack first:
//   docker compose up -d --build
// then either run them in Docker:
//   docker compose --profile test run --rm e2e
// or on your machine (needs Node):
//   cd e2e && npm ci && npx playwright install chromium && npx playwright test
export default defineConfig({
  testDir: './tests',
  // The tests share one database and emulator; run them one at a time.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? 'list' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:8080',
    viewport: { width: 1300, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{
    name: 'chromium',
    use: {
      ...devices['Desktop Chrome'],
      viewport: { width: 1300, height: 900 },
      // PW_CHANNEL=chrome uses your installed Google Chrome instead of downloading Playwright's.
      channel: process.env.PW_CHANNEL || undefined,
    },
  }],
})
