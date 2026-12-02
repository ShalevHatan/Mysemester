import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig, devices } from '@playwright/test';
import { applyTestEnv, TEST_SITE_PORT } from './tests/test-env.mjs';

// Every E2E run uses the separate test stack from .env.test, never .env.local. Applying it here
// passes it to the global setup, the workers (seeding helpers) and the web server below. Next
// gives these inherited values precedence over the .env.local it reads from disk.
applyTestEnv();

// Next fills any variable missing from the environment with the developer's .env.local, so
// every key there must also come from .env.test. Key names only; values are never printed.
if (existsSync('.env.local')) {
  const leaking = Object.keys(parseEnv(readFileSync('.env.local', 'utf8'))).filter(
    (key) => process.env[key] === undefined,
  );
  if (leaking.length > 0) {
    throw new Error(
      `.env.local has keys that .env.test lacks, so the E2E server would use the developer's values: ` +
        `${leaking.join(', ')}. Add them to .env.test (npm run db:test:env writes the generated ones).`,
    );
  }
}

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
    // CI serves the build made by `npm run build:test`; locally a dev server runs. Both use
    // their own port and build directory (.next-test), so the developer's `next dev` on 3000
    // and their .next are never touched.
    command: process.env.CI ? `npx next start -p ${TEST_SITE_PORT}` : `npx next dev -p ${TEST_SITE_PORT}`,
    url: baseURL,
    // Never reuse a server: one already on the port could be running with another environment.
    reuseExistingServer: false,
    env: { NEXT_DIST_DIR: '.next-test' },
    timeout: 120_000,
  },
});
