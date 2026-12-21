import { expect, test, type Page } from '@playwright/test';
import { seedCalendar } from '../tests/integration/helpers/calendar';
import { seedHomeItems } from '../tests/integration/helpers/home-items';
import { seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';

// Stage 12: the security headers, the nonce-based Content Security Policy on every page, the
// hardened auth cookies and the Origin check on sign-out.
let user: TestUser;

test.beforeAll(async () => {
  user = await createTestUser('e2e-security');
  await seedMoodleSource(user.id);
  await seedHomeItems(user.id);
  await seedCalendar(user.id);
});

test.afterAll(async () => {
  if (user) await deleteTestUser(user.id);
});

/** Signs in through the password form. */
async function signIn(page: Page) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

/** Collects what the browser blocked: CSP console errors and securitypolicyviolation events. */
async function watchCsp(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on('console', (msg) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(msg.text())) violations.push(`${page.url()}: ${msg.text()}`);
  });
  await page.exposeFunction('__cspViolation', (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __cspViolation: (v: string) => void }).__cspViolation(
        `${location.pathname}: ${e.violatedDirective} blocked ${e.blockedURI}`,
      );
    });
  });
  return violations;
}

test('every page response carries the security headers and a policy with a fresh nonce', async ({ request }) => {
  const first = await request.get('/login');
  const headers = first.headers();
  const csp = headers['content-security-policy'];
  expect(csp).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("base-uri 'self'");
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(headers['strict-transport-security']).toBe('max-age=63072000; includeSubDomains');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['permissions-policy']).toContain('camera=()');
  expect(headers['x-powered-by']).toBeUndefined();

  const nonce = (value: string) => /'nonce-([^']+)'/.exec(value)?.[1];
  // A nonce the client sends is never used.
  const second = await request.get('/login', { headers: { 'x-nonce': 'attacker', 'content-security-policy': "script-src 'nonce-attacker'" } });
  const secondNonce = nonce(second.headers()['content-security-policy']);
  expect(secondNonce).toBeTruthy();
  expect(secondNonce).not.toBe('attacker');
  expect(secondNonce).not.toBe(nonce(csp));
  expect(await second.text()).not.toContain('attacker');
});

test('redirects and static files carry the headers too', async ({ request }) => {
  const redirect = await request.get('/', { maxRedirects: 0 });
  expect(redirect.status()).toBe(307);
  expect(redirect.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(redirect.headers()['x-content-type-options']).toBe('nosniff');

  const worker = await request.get('/sw.js');
  expect(worker.status()).toBe(200);
  expect(worker.headers()['x-content-type-options']).toBe('nosniff');
  expect(worker.headers()['x-frame-options']).toBe('DENY');
});

test('a page path that looks like an image file still goes through the proxy', async ({ request }) => {
  // The proxy used to skip every path ending in an image extension, so /courses/x.png was
  // rendered with no sign-in redirect at the proxy and no Content-Security-Policy.
  for (const path of ['/courses/x.png', '/reports/x.svg', '/courses/00000000-0000-4000-8000-000000000000.ico', '/x.jpg']) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(307);
    expect(res.headers()['location'], path).toBe('/login');
    expect(res.headers()['content-security-policy'], path).toContain("frame-ancestors 'none'");
  }
  for (const path of ['/favicon.ico', '/icon.png', '/apple-icon.png']) {
    const icon = await request.get(path, { maxRedirects: 0 });
    expect(icon.status(), path).toBe(200);
  }
});

test('the scripts on a page carry the nonce of its policy', async ({ request }) => {
  const res = await request.get('/login');
  const nonce = /'nonce-([^']+)'/.exec(res.headers()['content-security-policy'])![1];
  const scripts = (await res.text()).match(/<script\b[^>]*>/g) ?? [];
  expect(scripts.length).toBeGreaterThan(0);
  for (const tag of scripts) expect(tag).toContain(`nonce="${nonce}"`);
});

test('no page breaks the policy: signed out, the demo, and every signed-in page', async ({ page }) => {
  const violations = await watchCsp(page);

  for (const path of ['/login', '/privacy', '/demo']) {
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
  }
  await signIn(page);
  // The sign-in form is a Server Action: it only works once the page's scripts ran.
  for (const path of ['/', '/calendar', '/assignments', '/courses', '/exams', '/activity', '/settings', '/settings/sources', '/settings/notifications', '/settings/account', '/no-such-page']) {
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');
  }
  // The routes with a dynamic segment: a course page and its report.
  await page.goto('/courses');
  const course = await page.locator('a[href^="/courses/"]').first().getAttribute('href');
  expect(course).toBeTruthy();
  for (const path of [course!, course!.replace('/courses/', '/reports/')]) {
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
    await page.waitForLoadState('networkidle');
  }
  expect(violations).toEqual([]);
});

test('the auth cookies are httpOnly and SameSite=Lax, so page scripts cannot read them', async ({ page, context }) => {
  await signIn(page);
  const auth = (await context.cookies()).filter((c) => c.name.startsWith('sb-'));
  expect(auth.length).toBeGreaterThan(0);
  for (const cookie of auth) {
    expect(cookie.httpOnly, cookie.name).toBe(true);
    expect(cookie.sameSite, cookie.name).toBe('Lax');
  }
  expect(await page.evaluate(() => document.cookie)).not.toContain('sb-');
});

test('a sign-out request from another origin is refused and the session survives', async ({ page }) => {
  await signIn(page);
  const forged = await page.request.post('/auth/signout', { headers: { origin: 'https://evil.example' }, maxRedirects: 0 });
  expect(forged.status()).toBe(403);
  await page.goto('/');
  await expect(page).toHaveURL('/');

  await page.getByRole('button', { name: 'יציאה' }).first().click();
  await expect(page).toHaveURL(/\/login(\?signed_out=1)?$/);
});

test('robots.txt is served to a signed-out visitor as text, not as a redirect to the login page', async ({ request }) => {
  const response = await request.get('/robots.txt', { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/plain');
  const body = await response.text();
  expect(body).toMatch(/User-Agent: \*/i);
  expect(body).toContain('Allow: /demo');
  expect(body).toContain('Disallow: /');
});

test('the health address answers a signed-out monitor with one word, never with the login page', async ({ request }) => {
  const response = await request.get('/api/health', { maxRedirects: 0 });
  // 200 while the scheduled sync keeps up, 503 when it is behind: both are answers, a redirect is not.
  expect([200, 503]).toContain(response.status());
  expect(response.headers()['cache-control']).toBe('no-store');
  expect(['ok', 'late']).toContain(await response.text());
});

test('the owner dashboard is a plain 404 for anyone but the owner', async ({ page, context, request }) => {
  // Signed out: the proxy sends the visitor to the login page, as for every private page.
  const signedOut = await request.get('/admin', { maxRedirects: 0 });
  expect([303, 307]).toContain(signedOut.status());
  expect(signedOut.headers()['location']).toContain('/login');

  // Signed in as a student (OWNER_USER_ID is never this test user): the page does not admit it exists.
  await signIn(page);
  const response = await page.goto('/admin');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'הדף הזה לא נמצא' })).toBeVisible();
  await expect(page.getByText('נכנסו היום')).toHaveCount(0);

  // The visit was counted once for today, in a cookie page scripts cannot read.
  const visit = (await context.cookies()).find((c) => c.name === 'visit_day');
  expect(visit?.httpOnly).toBe(true);
  expect(visit?.sameSite).toBe('Lax');
});
