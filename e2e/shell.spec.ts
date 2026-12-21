import AxeBuilder from '@axe-core/playwright';
import { settle } from './settle';
import { expect, test, type Page } from '@playwright/test';
import { readUsers, type Credentials } from './credentials';

const { a: userA, b: userB } = readUsers();

/** Signs in through the password form. */
async function signIn(page: Page, user: Credentials) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

test('an anonymous visit to / lands on /login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
});

test('a signed-out POST to /auth/signout redirects with 303 (not a replayed POST)', async ({ request }) => {
  const res = await request.post('/auth/signout', { maxRedirects: 0 });
  expect(res.status()).toBe(303);
  expect(res.headers()['location']).toMatch(/\/login$/);
});

test('a signed-out Server Action POST is not redirected by the proxy', async ({ request }) => {
  const res = await request.post('/', { headers: { 'next-action': 'x' }, maxRedirects: 0 });
  expect(res.status()).toBe(400);
});

test('a signed-out GET carrying a next-action header is still redirected to /login', async ({ request }) => {
  const res = await request.get('/', { headers: { 'next-action': 'x' }, maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers()['location']).toMatch(/\/login$/);
});

test('login page is Hebrew RTL with a skip link and a Google button', async ({ page }) => {
  await page.goto('/login');
  await expect(page.locator('html[lang=he][dir=rtl]')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'דלג לתוכן' })).toBeAttached();
  await expect(page.getByRole('button', { name: 'כניסה עם Google' })).toBeVisible();
});

test('the login page tells a new visitor what the site does and who it is for, with one way in', async ({ page }) => {
  await page.goto('/login');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'הסמסטר שלי' })).toBeVisible();
  await expect(main.getByText('כל מה שצריך לעשות השבוע בלימודים, במקום אחד.')).toBeVisible();
  await expect(main.getByRole('listitem')).toHaveText([
    'מטלות ובחנים מגיעים לבד מה־Moodle.',
    'שיעורים ומבחנים מגיעים מהידיעון.',
    'רואים מה באיחור, מה להיום ומה השבוע.',
  ]);
  await expect(main.getByText('מיועד לסטודנטים במכללת בראודה.', { exact: false })).toBeVisible();
  // The demo is for whoever was given its address; the login page offers the Google sign-in only.
  await expect(main.locator('a[href="/demo"]')).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'כניסה עם Google' })).toBeVisible();
  // The email and password form of the tests has its own page; a visitor never sees it here.
  await expect(page.getByLabel('מייל')).toHaveCount(0);
  await expect(page.getByLabel('סיסמה')).toHaveCount(0);
  await expect(main.getByRole('button')).toHaveCount(1);
  await expect(main.getByRole('link', { name: 'מדיניות הפרטיות' })).toHaveAttribute('href', '/privacy');
});

// The two screens a visitor sees before signing in, on the site's canvas.
for (const width of [1280, 375]) {
  for (const path of ['/login', '/demo']) {
    test(`${path} (signed out) has no axe violations at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settle(page);
      await expect(page.locator('.app-canvas')).toHaveCount(1);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });
  }
}

test('a student signs in and sees their email isolated in bdi', async ({ page }) => {
  await signIn(page, userA);
  await expect(page.locator('bdi', { hasText: userA.email })).toBeVisible();
});

test('an unknown route shows the Hebrew not-found page', async ({ page }) => {
  await signIn(page, userA);
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'הדף הזה לא נמצא' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'חזרה לבית' })).toHaveAttribute('href', '/');
});

test('a cancelled Google sign-in returns to /login with a Hebrew message', async ({ page }) => {
  await page.goto('/auth/callback?error=access_denied');
  await expect(page).toHaveURL('/login?error=access_denied');
  // Next's route announcer is also role=alert, so match the message itself.
  await expect(page.getByRole('alert').filter({ hasText: 'ההתחברות בוטלה. אפשר לנסות שוב.' })).toHaveCount(1);
});

test('signing out in one tab sends the other open tabs to the login page', async ({ page, context }) => {
  await signIn(page, userA);
  const other = await context.newPage();
  await other.goto('/settings/account');
  await expect(other).toHaveURL(/\/settings\/account$/);
  await page.getByRole('button', { name: 'יציאה', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?signed_out=1$/);
  await expect(other).toHaveURL(/\/login$/);
  await other.close();
});

test('a signed-in student who opens the demo page stays in their own account', async ({ page }) => {
  await signIn(page, userA);
  await page.goto('/demo');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('bdi', { hasText: userA.email })).toBeVisible();
});

test('switching accounts shows only the second account', async ({ page }) => {
  await signIn(page, userA);
  await page.getByRole('button', { name: 'יציאה' }).click();
  await expect(page).toHaveURL(/\/login(\?signed_out=1)?$/);
  await signIn(page, userB);
  await expect(page.locator('bdi', { hasText: userB.email })).toBeVisible();
  await expect(page.getByText(userA.email)).toHaveCount(0);
});

test('clearing cookies on a protected page returns to /login', async ({ page, context }) => {
  await signIn(page, userA);
  await context.clearCookies();
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('on a 375px viewport the nav is behind a toggle', async ({ page }) => {
    await signIn(page, userA);
    const toggle = page.getByRole('button', { name: 'תפריט' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('link', { name: 'בית', exact: true })).toBeHidden();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: 'בית', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
  });
});

test('login and home have no axe violations', async ({ page }) => {
  await page.goto('/login');
  // The card fades in; axe reads colors only once it stands still.
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await signIn(page, userA);
  // The title streams in after the shell, and the home's areas after that, each with a fade:
  // wait for all of it so axe sees the settled document.
  await expect(page).toHaveTitle('הסמסטר שלי');
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

// The material design language: every color pair over the gradient and the materials passes axe,
// on desktop and on a phone with the menu open.
for (const width of [1280, 375]) {
  test.describe(`axe at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const path of ['/', '/settings/sources']) {
      test(`${path} has no axe violations at ${width}px`, async ({ page }) => {
        await signIn(page, userA);
        await page.goto(path);
        await expect(page).toHaveTitle(/הסמסטר שלי/);
        await expect(page.getByRole('status').filter({ hasText: 'טוען…' })).toHaveCount(0);
        if (width < 768) {
          await page.getByRole('button', { name: 'תפריט' }).click();
          await expect(page.getByRole('link', { name: 'בית', exact: true })).toBeVisible();
        }
        // The page's areas fade in: axe reads colors once they stand still.
        await settle(page);
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      });
    }
  });
}
