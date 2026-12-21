import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { settle } from './settle';
import { seedMoodleSource, seedYedionSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';

let newcomer: TestUser;
let halfway: TestUser;
let skipper: TestUser;
let connected: TestUser;

test.beforeAll(async () => {
  [newcomer, halfway, skipper, connected] = await Promise.all([
    createTestUser('e2e-welcome-new', { welcomed: false }),
    createTestUser('e2e-welcome-half', { welcomed: false }),
    createTestUser('e2e-welcome-skip', { welcomed: false }),
    createTestUser('e2e-welcome-done', { welcomed: false }),
  ]);
  await seedMoodleSource(halfway.id);
  await seedMoodleSource(connected.id);
  await seedYedionSource(connected.id);
});
test.afterAll(async () => {
  for (const u of [newcomer, halfway, skipper, connected]) if (u) await deleteTestUser(u.id);
});

/** Signs in through the password form. */
async function signIn(page: Page, user: TestUser) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
}
/** The guide's current step. */
const guide = (page: Page) => page.getByRole('region', { name: /^צעד \d מתוך 2/ });

test('a first sign-in lands on the guide: step 1 links to the Moodle export page and takes the link', async ({ page }) => {
  await signIn(page, newcomer);
  await expect(page).toHaveURL('/welcome');
  await expect(page.getByRole('heading', { level: 1, name: 'מחברים את הסמסטר שלך' })).toBeVisible();
  await expect(guide(page)).toContainText('צעד 1 מתוך 2');
  const out = guide(page).getByRole('link', { name: /פתח את דף הייצוא במודל/ });
  await expect(out).toHaveAttribute('href', 'https://moodle27.braude.ac.il/calendar/export.php');
  await expect(out).toHaveAttribute('target', '_blank');
  // The instructions are bold and plain: three short numbered lines.
  const steps = guide(page).getByRole('listitem');
  await expect(steps).toHaveCount(3);
  expect(await steps.first().evaluate((el) => Number(getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(600);

  // A link that is not Moodle's is refused in words, and the guide stays on step 1.
  await guide(page).getByLabel('קישור לוח השנה מהמודל').fill('https://example.com/x');
  await guide(page).getByRole('button', { name: 'חבר והמשך' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'זה לא קישור ייצוא של לוח השנה במודל' })).toHaveCount(1);
  await expect(guide(page)).toContainText('צעד 1 מתוך 2');
  // The form is emptied after the refusal, so the arrow is back on the paste line.
  await expect(guide(page).locator('[aria-current="step"]')).toHaveText(/העתק את הקישור/);
});

test('an arrow walks the student through step 1: open the page, come back, paste, send', async ({ page, context }) => {
  // The outside page is never loaded: the guide only needs the tab to open.
  await context.route('https://moodle27.braude.ac.il/**', (r) => r.fulfill({ contentType: 'text/html', body: '' }));
  await signIn(page, newcomer);
  const now = guide(page).locator('[aria-current="step"]');
  const open = guide(page).getByRole('link', { name: /פתח את דף הייצוא במודל/ });
  const stage = guide(page).locator('[data-stage]');

  // 1. The first line, and a ring on the button that opens the export page.
  await expect(now).toHaveText(/פתח את דף הייצוא במודל/);
  await expect(stage).toHaveAttribute('data-stage', '1');

  // 2. Opening it moves to the line done there; 3. coming back moves to the paste line.
  const [tab] = await Promise.all([context.waitForEvent('page'), open.click()]);
  await expect(now).toHaveText(/כל האירועים/);
  await tab.close();
  // A real browser fires focus when the student returns to this tab; headless Chromium does not.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(now).toHaveText(/העתק את הקישור/);
  await expect(guide(page).getByRole('listitem').first()).toContainText('(בוצע)');
  await expect(stage).toHaveAttribute('data-stage', '3');

  // 4. A pasted link: every line is done and the ring is on the send button.
  await guide(page).getByLabel('קישור לוח השנה מהמודל').fill('https://moodle27.braude.ac.il/calendar/export_execute.php');
  await expect(now).toHaveCount(0);
  await expect(stage).toHaveAttribute('data-stage', '4');
  // Emptying the field goes back to the paste line.
  await guide(page).getByLabel('קישור לוח השנה מהמודל').fill('');
  await expect(now).toHaveText(/העתק את הקישור/);

  // Step 2 starts its own guide: the arrow on its first line, nothing done yet.
  await guide(page).getByLabel('קישור לוח השנה מהמודל').fill('https://moodle27.braude.ac.il/x');
  await guide(page).getByRole('link', { name: 'דלג בינתיים' }).click();
  await expect(guide(page)).toContainText('צעד 2 מתוך 2');
  await expect(now).toHaveText(/פתח את תחנת המידע/);
  await expect(stage).toHaveAttribute('data-stage', '1');
});

test('"דלג בינתיים" twice reaches the home page, and the guide does not come back', async ({ page }) => {
  await signIn(page, skipper);
  await expect(page).toHaveURL('/welcome');
  await guide(page).getByRole('link', { name: 'דלג בינתיים' }).click();
  await expect(guide(page)).toContainText('צעד 2 מתוך 2');
  await expect(guide(page).getByRole('link', { name: /פתח את תחנת המידע/ })).toHaveAttribute('href', 'https://info.braude.ac.il/yedion/fireflyweb.aspx');
  await guide(page).getByRole('button', { name: 'דלג בינתיים' }).click();
  await expect(page).toHaveURL('/');
  // Home keeps a way back to the guide.
  const start = page.getByRole('region', { name: 'נתחיל לבנות את הסמסטר' });
  await expect(start.getByRole('link', { name: 'להדרכה צעד אחר צעד' })).toHaveAttribute('href', '/welcome');
  await page.reload();
  await expect(page).toHaveURL('/');
});

test('with Moodle connected the guide opens on step 2; with both, it says so and leads home', async ({ page }) => {
  await signIn(page, halfway);
  await expect(page).toHaveURL('/');
  await page.goto('/welcome');
  await expect(guide(page)).toContainText('צעד 2 מתוך 2');
  await expect(guide(page).getByLabel('קישור היומן מתחנת המידע')).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, connected);
  await expect(page).toHaveURL('/');
  await page.goto('/welcome');
  await expect(page.getByText('הכול מחובר')).toBeVisible();
  await expect(page.getByRole('link', { name: 'למסך הבית' })).toHaveAttribute('href', '/');
});

for (const width of [1280, 375]) {
  test(`the guide has no axe violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, newcomer);
    await expect(guide(page)).toBeVisible();
    await settle(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary}`).join(' | ')}`)).toEqual([]);
    await page.goto('/welcome?step=2');
    await expect(guide(page)).toContainText('צעד 2 מתוך 2');
    await settle(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
