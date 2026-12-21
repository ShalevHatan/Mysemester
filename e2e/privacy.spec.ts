import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedHomeItems } from '../tests/integration/helpers/home-items';
import { seedFailedMoodleSource, seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';
import { settle } from './settle';

test.describe.configure({ mode: 'serial' });

let leaving: TestUser;
let lost: TestUser;

test.beforeAll(async () => {
  [leaving, lost] = await Promise.all([createTestUser('e2e-leaving'), createTestUser('e2e-lost')]);
  await seedMoodleSource(leaving.id);
  await seedHomeItems(leaving.id);
  await seedFailedMoodleSource(lost.id);
});

test.afterAll(async () => {
  // `leaving` deleted their own account in the test; deleting again only cleans up after a failure.
  await Promise.allSettled([leaving, lost].filter(Boolean).map((u) => deleteTestUser(u.id)));
});

/** Signs in through the password form. */
async function signIn(page: Page, user: TestUser) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
}

test('the privacy policy is public, in Hebrew, and linked from the login page', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'מדיניות הפרטיות' }).click();
  await expect(page).toHaveURL('/privacy');
  await expect(page.getByRole('heading', { level: 1, name: 'מדיניות פרטיות' })).toBeVisible();
  for (const h of ['מה נאסף ולמה', 'כמה זמן', 'איך מוחקים', 'מי מעבד את הנתונים', 'יצירת קשר']) {
    await expect(page.getByRole('heading', { level: 2, name: h })).toBeVisible();
  }
  // The nightly backup keeps a deleted account for a while, and the policy has to say so.
  await expect(page.getByRole('main')).toContainText('עותק גיבוי יומי, מוצפן, נשמר עד 14 יום');
  await expect(page.getByRole('main')).toContainText('GitHub: אחסון עותק הגיבוי היומי, במאגר פרטי');
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('lost access to Moodle shows an explanation, and the app keeps working', async ({ page }) => {
  await signIn(page, lost);
  await expect(page).toHaveURL('/');
  const banner = page.getByRole('status').filter({ hasText: 'הסנכרון עם המודל נכשל' });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('כל הנתונים שלך נשמרו');
  await expect(banner.getByRole('link', { name: 'לחשבון ולמחיקה' })).toHaveAttribute('href', '/settings/account');
});

test('deleting the account asks for "מחק", removes everything, and signs out', async ({ page }) => {
  await signIn(page, leaving);
  await expect(page).toHaveURL('/');
  await page.goto('/settings/account');
  await page.getByRole('button', { name: 'מחיקת החשבון' }).click();
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'מחק את החשבון לצמיתות' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'הקלד ״מחק״' })).toBeVisible();

  await page.getByLabel('כדי לאשר, הקלד ״מחק״').fill('מחק');
  await page.getByRole('button', { name: 'מחק את החשבון לצמיתות' }).click();
  await expect(page).toHaveURL('/login?deleted=1');
  await expect(page.getByRole('status').filter({ hasText: 'החשבון וכל הנתונים שבו נמחקו.' })).toBeVisible();

  // The same credentials no longer sign in.
  await signIn(page, leaving);
  await expect(page).toHaveURL(/\/login/);
});
