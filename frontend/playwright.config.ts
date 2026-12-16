import { defineConfig, devices } from '@playwright/test'

// End-to-end tests against the real backend: it, and its docker compose services, must
// be running. E2E_API_URL and E2E_MAILPIT_URL point elsewhere than the defaults (the
// backend on 8080, Mailpit's inbox on 8025). With E2E_APP_URL, the tests use the app
// already served there, e.g. by the Docker image, instead of building and serving it.
const APP_URL = process.env.E2E_APP_URL ?? 'http://localhost:3000'
const CI = !!process.env.CI

export default defineConfig({
  testDir: 'e2e',
  // Not *.test.ts: Vitest runs those.
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: APP_URL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.E2E_APP_URL
    ? undefined
    : {
        // The production build, as users get it. Locally, a dev server already on 3000 is used.
        command: 'npm run build && npm run preview',
        url: APP_URL,
        reuseExistingServer: !CI,
        timeout: 120_000,
        env: { VITE_API_URL: process.env.E2E_API_URL ?? 'http://localhost:8080' },
      },
})
