import { defineConfig, devices } from '@playwright/test';
import { applyTestEnv, TEST_SITE_PORT } from './tests/test-env.mjs';

// Every E2E run uses the separate test stack from .env.test, never .env.local. Applying it here
// passes it to the global setup, the workers (seeding helpers) and the web server below. Next
// gives these inherited values precedence over the .env.local it reads from disk.
applyTestEnv();

const baseURL = `http://localhost:${TEST_SITE_PORT}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // CI serves the build made by `npm run build:test`. Locally a dev server runs on its own
    // port and build directory, so it can run beside the developer's `next dev` on 3000.
    command: process.env.CI ? `npx next start -p ${TEST_SITE_PORT}` : `npx next dev -p ${TEST_SITE_PORT}`,
    url: baseURL,
    // Never reuse a server: one already on 3100 could be running with another environment.
    reuseExistingServer: false,
    env: process.env.CI ? {} : { NEXT_DIST_DIR: '.next-test' },
    timeout: 120_000,
  },
});
