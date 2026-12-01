import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedHomeItems, type SeededHomeItems } from '../tests/integration/helpers/home-items';
import { seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';

// Own users: a seeded student whose items the tests change in order, and one with nothing at all.
test.describe.configure({ mode: 'serial' });

let student: TestUser;
let newcomer: TestUser;
let items: SeededHomeItems;

test.beforeAll(async () => {
  [student, newcomer] = await Promise.all([createTestUser('e2e-home'), createTestUser('e2e-home-empty')]);
  await seedMoodleSource(student.id);
  items = await seedHomeItems(student.id);
});

test.afterAll(async () => {
  await Promise.all([student, newcomer].filter(Boolean).map((u) => deleteTestUser(u.id)));
});

async function signIn(page: Page, user: TestUser) {
  await page.goto('/login');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

const card = (page: Page) => page.getByRole('region', { name: 'מה על הפרק' });
const group = (page: Page, name: string) => card(page).getByRole('region', { name, exact: true });
const box = (page: Page, title: string) => page.getByRole('checkbox', { name: `סימון השלמה: ${title}` });
const doneButton = (page: Page) => card(page).getByRole('button', { name: /^הושלמו \(\d+\)$/ });

/** Every save has returned (a reload would otherwise cancel one still in flight). */
async function saved(page: Page) {
  await expect(page.locator('[data-tasks-card][data-pending]')).toHaveCount(0);
}

async function expandDone(page: Page) {
  const button = doneButton(page);
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

test('the home shows the title, the three groups with their tags, and keeps quiz openings out', async ({ page }) => {
  await signIn(page, student);
  await expect(page.getByRole('heading', { level: 1, name: 'הקורסים שלי' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'לתכנון השבוע (בקרוב)' })).toHaveAttribute('aria-disabled', 'true');

  const overdue = group(page, 'באיחור');
  await expect(overdue.getByRole('listitem').filter({ hasText: items.overdue })).toContainText('באיחור');
  const tagged = overdue.getByRole('listitem').filter({ hasText: items.tagged });
  await expect(tagged).toContainText('מועד ידני');
  await expect(tagged).toContainText('לא הופיע בייצוא האחרון');
  if (items.today) await expect(group(page, 'היום').getByText(items.today, { exact: true })).toBeVisible();
  if (items.week) await expect(group(page, 'השבוע').getByText(items.week, { exact: true })).toBeVisible();

  // Quiz openings are information only.
  await expect(page.getByText(items.quizOpen, { exact: true })).toHaveCount(0);
  // Done items wait behind "הושלמו (N)".
  await expect(doneButton(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText(items.done, { exact: true })).toHaveCount(0);
  await expandDone(page);
  await expect(box(page, items.done)).toHaveAttribute('aria-checked', 'true');
});

test('items due before connecting are listed apart, never as overdue', async ({ page }) => {
  await signIn(page, student);
  const pre = card(page).getByRole('region', { name: /^לפני שחיברת: .* סמן מה כבר הגשת\.$/ });
  await expect(pre.getByText(items.preConnection, { exact: true })).toBeVisible();
  await expect(group(page, 'באיחור').getByText(items.preConnection, { exact: true })).toHaveCount(0);
  await expect(pre.getByRole('listitem').filter({ hasText: items.preConnection })).not.toContainText('באיחור');
});

test('checking moves an item to "הושלמו", and "בטל" restores its previous status', async ({ page }) => {
  await signIn(page, student);
  // Set "בעבודה" first, from the row's status menu.
  await card(page).getByRole('button', { name: `לא התחלתי, אפשרויות עבור ${items.tagged}` }).click();
  await page.getByRole('dialog', { name: `אפשרויות עבור ${items.tagged}` }).getByRole('button', { name: 'בעבודה' }).click();
  const status = card(page).getByRole('button', { name: `בעבודה, אפשרויות עבור ${items.tagged}` });
  await expect(status).toBeVisible();

  const overdue = group(page, 'באיחור');
  await box(page, items.tagged).click();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'סומנה כהושלמה' });
  await expect(toast).toBeVisible();
  await expect(overdue.getByText(items.tagged, { exact: true })).toHaveCount(0);
  await expandDone(page);
  await expect(box(page, items.tagged)).toHaveAttribute('aria-checked', 'true');

  await toast.getByRole('button', { name: 'בטל' }).click();
  await expect(overdue.getByText(items.tagged, { exact: true })).toBeVisible();
  await expect(box(page, items.tagged)).toHaveAttribute('aria-checked', 'false');
  await expect(status).toBeVisible();

  // Saved: still open and in progress after a reload.
  await saved(page);
  await page.reload();
  await expect(group(page, 'באיחור').getByText(items.tagged, { exact: true })).toBeVisible();
  await expect(card(page).getByRole('button', { name: `בעבודה, אפשרויות עבור ${items.tagged}` })).toBeVisible();
});

test('Space on the box checks it at once, and the check is saved', async ({ page }) => {
  await signIn(page, student);
  const target = box(page, items.overdue);
  await target.focus();
  await page.keyboard.press('Space');
  await expect(group(page, 'באיחור').getByText(items.overdue, { exact: true })).toHaveCount(0);
  // Focus stays in the list instead of falling back to the page.
  await expect(page.locator(':focus')).toHaveAttribute('role', /checkbox|button/);

  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'סומנה כהושלמה' })).toBeVisible();
  await saved(page);
  await page.reload();
  await expandDone(page);
  await expect(box(page, items.overdue)).toHaveAttribute('aria-checked', 'true');
});

test('a fast double click leaves one consistent row: the last click wins', async ({ page }) => {
  await signIn(page, student);
  const target = box(page, items.preConnection);
  await target.dblclick();
  await expect(target).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('checkbox', { name: `סימון השלמה: ${items.preConnection}` })).toHaveCount(1);
  await page.reload();
  await expect(box(page, items.preConnection)).toHaveAttribute('aria-checked', 'false');
  await expect(box(page, items.preConnection)).toHaveCount(1);
});

test('a failed save puts the item back and says so', async ({ page }) => {
  await signIn(page, student);
  // Every Server Action call fails at the network.
  await page.route('**/*', (route) =>
    route.request().method() === 'POST' && route.request().headers()['next-action'] ? route.abort() : route.continue(),
  );
  const target = box(page, items.preConnection);
  await target.click();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'לא הצלחנו לשמור. נסה שוב.' })).toBeVisible();
  await expect(box(page, items.preConnection)).toHaveAttribute('aria-checked', 'false');
  await saved(page);
  await page.unroute('**/*');
  await page.reload();
  await expect(box(page, items.preConnection)).toHaveAttribute('aria-checked', 'false');
});

test('a student with no source and no items sees the first steps', async ({ page }) => {
  await signIn(page, newcomer);
  const start = page.getByRole('region', { name: 'נתחיל לבנות את הסמסטר' });
  await expect(start).toBeVisible();
  await expect(start.getByRole('link', { name: 'חבר את המודל' })).toHaveAttribute('href', '/settings/sources');
  await expect(start.getByRole('link', { name: 'חבר את הידיעון' })).toHaveAttribute('href', '/settings/sources');
  await expect(page.getByRole('region', { name: 'מה על הפרק' })).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

for (const width of [1280, 375]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test(`the home has no axe violations at ${width}px, with "הושלמו" and a status menu open`, async ({ page }) => {
      await signIn(page, student);
      await expect(card(page)).toBeVisible();
      await expect(page.getByRole('region', { name: 'המבחן הקרוב' })).toBeVisible();
      // Past the 0-90ms entry stagger and its 200ms fade.
      await page.waitForTimeout(400);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

      await expandDone(page);
      await card(page).getByRole('button', { name: `אפשרויות עבור ${items.tagged}` }).click();
      await expect(page.getByRole('dialog', { name: `אפשרויות עבור ${items.tagged}` })).toBeVisible();
      await page.waitForTimeout(250);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });
  });
}
