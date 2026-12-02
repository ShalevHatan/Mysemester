// The environment every test that touches a database runs with: the separate test stack
// (supabase-test/, `npm run db:test:start`) as written to .env.test by `npm run db:test:env`.
// .env.local belongs to the developer stack and is never read here.
// No Vitest or Playwright imports: vitest.config.ts, playwright.config.ts and the Playwright
// global setup all load this file.
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export const TEST_ENV_FILE = '.env.test';
// The E2E web server port. E2E_PORT overrides it when 3300 is taken by something else.
export const TEST_SITE_PORT = Number(process.env.E2E_PORT) || 3300;

// The only Supabase API the tests may use: the test stack (supabase-test/supabase/config.jsonc).
// Anything else, including a missing URL, fails closed: a test pointed at the developer stack
// would write to, and clean up in, the developer's own data.
const TEST_STACK_HOSTS = new Set(['localhost', '127.0.0.1']);
const TEST_STACK_API_PORT = '55321';

/** @param {string | undefined} url */
function assertTestStackUrl(url) {
  const fix = 'Start the test stack and write .env.test: npm run db:test:start && npm run db:test:env';
  if (!url) throw new Error(`NEXT_PUBLIC_SUPABASE_URL is not set. ${fix}`);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`NEXT_PUBLIC_SUPABASE_URL is not a URL (${url}). ${fix}`);
  }
  if (!TEST_STACK_HOSTS.has(parsed.hostname) || parsed.port !== TEST_STACK_API_PORT) {
    throw new Error(
      `Tests run only against the local test stack (http://127.0.0.1:${TEST_STACK_API_PORT}), ` +
        `not ${parsed.origin}. ${fix}`,
    );
  }
}

/**
 * Reads .env.test (values from the file win over the inherited environment; E2E_PORT moves
 * NEXT_PUBLIC_SITE_URL to that port). Without the file, as in a job that exported the
 * variables itself, the inherited environment is used.
 * Throws unless the Supabase URL is the test stack's API (fails closed).
 * @returns {Record<string, string>}
 */
export function loadTestEnv() {
  const fromFile = existsSync(TEST_ENV_FILE)
    ? /** @type {Record<string, string>} */ (parseEnv(readFileSync(TEST_ENV_FILE, 'utf8')))
    : {};
  assertTestStackUrl(fromFile.NEXT_PUBLIC_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL);
  // With E2E_PORT the app's own URL follows the port (.env.test has the 3300 default).
  if (process.env.E2E_PORT) fromFile.NEXT_PUBLIC_SITE_URL = `http://localhost:${TEST_SITE_PORT}`;
  return fromFile;
}

/** Applies loadTestEnv() to process.env, overriding inherited values. */
export function applyTestEnv() {
  Object.assign(process.env, loadTestEnv());
}
