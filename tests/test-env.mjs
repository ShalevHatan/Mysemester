// The environment every test that touches a database runs with: the separate test stack
// (supabase-test/, `npm run db:test:start`) as written to .env.test by `npm run db:test:env`.
// .env.local belongs to the developer stack and is never read here.
// No Vitest or Playwright imports: vitest.config.ts, playwright.config.ts and the Playwright
// global setup all load this file.
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const TEST_ENV_FILE = '.env.test';
// The E2E web server port. E2E_PORT overrides it when 3100 is taken by something else.
export const TEST_SITE_PORT = Number(process.env.E2E_PORT) || 3100;

// Ports of the developer stack (supabase/config.jsonc). A test pointed at them would write to,
// and clean up in, the developer's own data.
const DEV_STACK_PORTS = new Set(['54321', '54322']);

/**
 * Reads .env.test (values from the file win over the inherited environment; E2E_PORT moves
 * NEXT_PUBLIC_SITE_URL to that port). Without the file, as in a job that exported the
 * variables itself, the inherited environment is used.
 * Throws when the Supabase URL points at the developer stack.
 * @returns {Record<string, string>}
 */
export function loadTestEnv() {
  const fromFile = existsSync(TEST_ENV_FILE)
    ? /** @type {Record<string, string>} */ (parseEnv(readFileSync(TEST_ENV_FILE, 'utf8')))
    : {};
  const url = fromFile.NEXT_PUBLIC_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (url) {
    const { port } = new URL(url);
    if (DEV_STACK_PORTS.has(port)) {
      throw new Error(
        `Tests refuse to run against the developer Supabase stack (${url}). ` +
          'Start the test stack and write .env.test: npm run db:test:start && npm run db:test:env',
      );
    }
  }
  // With E2E_PORT the app's own URL follows the port (.env.test has the 3100 default).
  if (process.env.E2E_PORT) fromFile.NEXT_PUBLIC_SITE_URL = `http://localhost:${TEST_SITE_PORT}`;
  return fromFile;
}

/** Applies loadTestEnv() to process.env, overriding inherited values. */
export function applyTestEnv() {
  Object.assign(process.env, loadTestEnv());
}
