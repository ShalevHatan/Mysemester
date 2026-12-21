import AxeBuilder from '@axe-core/playwright';
import { settle } from './settle';
import { expect, test, type Page } from '@playwright/test';
import { seedFailedMoodleSource, seedMoodleSource } from '../tests/integration/helpers/sources';
import { readUsers, type Credentials } from './credentials';

const { a: userA, b: userB } = readUsers();

// One seeded source for user A, so the file runs in a single worker.
test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await seedMoodleSource(userA.id);
});

/** Signs in through the password form. */
async function signIn(page: Page, user: Credentials) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

test('pasting a non-Moodle link shows the Hebrew message and saves nothing', async ({ page }) => {
  await signIn(page, userB);
  await page.goto('/settings/sources');
  const input = page.getByLabel('קישור לוח השנה מהמודל');
  await input.fill('https://example.com/x');
  // The Yedion form has its own "חבר": press the one in the Moodle form.
  await input.locator('xpath=ancestor::form').getByRole('button', { name: 'חבר', exact: true }).click();
  const alert = page.getByRole('alert').filter({ hasText: 'זה לא קישור ייצוא של לוח השנה במודל' });
  await expect(alert).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'מקורות', level: 1 })).toBeFocused();
  // The pasted link is never echoed back.
  await expect(page.getByText('example.com')).toHaveCount(0);
  await page.reload();
  // Nothing was saved: no connected card ("מחובר · ..."), the form is still there.
  await expect(page.getByText(/^מחובר ·/)).toHaveCount(0);
  await expect(page.getByLabel('קישור לוח השנה מהמודל')).toBeVisible();
  // The instructions link to the export page and say to sign in to Moodle first.
  await expect(page.getByRole('link', { name: /ייצוא לוח שנה במודל/ })).toHaveAttribute('href', 'https://moodle27.braude.ac.il/calendar/export.php');
  await expect(page.getByText('ודא שאתה מחובר למודל', { exact: false })).toBeVisible();
});

test('a connected student sees their items on the home list and a connected source', async ({ page }) => {
  await signIn(page, userA);
  await expect(page.getByText('פיזיקה להנדסת תכנה').filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('עודכן לאחרונה:')).toBeVisible();
  // Due before the source was connected: listed apart (collapsed until opened), with its date.
  await page.getByRole('button', { name: /^הצג \(\d+\)$/ }).click();
  const item = page.getByRole('listitem').filter({ hasText: "מטלה מס' 1 - מושגי יסוד בקינמטיקה" });
  await expect(item).toContainText('חמישי 26.11, 08:00');
  // Quiz openings are information only, never a deadline: at most the closing ("בוחן 4") is a row.
  expect(await page.locator('[data-task-row] bdi').filter({ hasText: /^בוחן 4$/ }).count()).toBeLessThanOrEqual(1);

  await page.goto('/settings/sources');
  await expect(page.getByText('מחובר · moodle27.braude.ac.il')).toBeVisible();
  await expect(page.getByRole('button', { name: 'רענן עכשיו' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'נתק' })).toBeVisible();
  // The export link itself is never rendered.
  await expect(page.getByText('authtoken')).toHaveCount(0);
  expect(await page.content()).not.toContain('authtoken');
});

test('the cron route rejects calls without the right bearer token', async ({ request }) => {
  const none = await request.post('/api/cron/sync');
  expect(none.status()).toBe(401);
  expect(await none.text()).toBe('');
  const wrong = await request.post('/api/cron/sync', { headers: { authorization: 'Bearer nope' } });
  expect(wrong.status()).toBe(401);
});

test('sources and home have no axe violations', async ({ page }) => {
  await signIn(page, userB);
  await page.goto('/settings/sources');
  await expect(page.getByLabel('קישור לוח השנה מהמודל')).toBeVisible();
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'יציאה' }).click();
  await expect(page).toHaveURL(/\/login(\?signed_out=1)?$/);
  await signIn(page, userA);
  await expect(page).toHaveTitle('הסמסטר שלי');
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.goto('/settings/sources');
  await expect(page.getByText('מחובר · moodle27.braude.ac.il')).toBeVisible();
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a failed first connection says so; disconnect asks first and moves focus', async ({ page }) => {
  await seedFailedMoodleSource(userB.id);
  await signIn(page, userB);
  await page.goto('/settings/sources');
  await expect(page.getByText('החיבור נכשל · moodle27.braude.ac.il')).toBeVisible();
  await expect(page.getByText('מחובר ·')).toHaveCount(0);
  await expect(page.getByText('הקישור למודל כבר לא עובד. צור קישור חדש במודל והדבק אותו כאן.').first()).toBeVisible();

  // The first press only asks.
  await page.getByRole('button', { name: 'נתק' }).click();
  const confirm = page.getByRole('group', { name: 'לנתק את המודל? המטלות שכבר סונכרנו יישארו.' });
  await expect(confirm).toBeVisible();
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await confirm.getByRole('button', { name: 'ביטול' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.getByText('החיבור נכשל · moodle27.braude.ac.il')).toBeVisible();

  await page.getByRole('button', { name: 'נתק' }).click();
  await confirm.getByRole('button', { name: 'נתק', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'המודל נותק.' })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'מקורות', level: 1 })).toBeFocused();
  await expect(page.getByLabel('קישור לוח השנה מהמודל')).toBeVisible();
});
