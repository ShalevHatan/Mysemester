import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedFlaggedItems } from '../tests/integration/helpers/flags';
import { seedHomeItems, type SeededHomeItems } from '../tests/integration/helpers/home-items';
import { seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';
import { settle } from './settle';

test.describe.configure({ mode: 'serial' });

let student: TestUser;
let items: SeededHomeItems;
let flagged: Awaited<ReturnType<typeof seedFlaggedItems>>;

test.beforeAll(async () => {
  student = await createTestUser('e2e-board');
  await seedMoodleSource(student.id);
  items = await seedHomeItems(student.id);
  flagged = await seedFlaggedItems(student.id);
});

test.afterAll(async () => {
  if (student) await deleteTestUser(student.id);
});

/** Signs in through the password form. */
async function signIn(page: Page) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(student.email);
  await page.getByLabel('סיסמה').fill(student.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

/** A column of the board, by the start of its name. */
const column = (page: Page, name: string) => page.getByRole('region', { name: new RegExp(`^${name}`) });
/** An item's card on the board. */
const card = (page: Page, title: string) => page.locator('[data-card]').filter({ hasText: title });

test('scenario 3 and "חדש": a moved date and a new item are tagged on the home page once, then cleared', async ({ page }) => {
  await signIn(page);
  const tasks = page.getByRole('region', { name: 'מה על הפרק' });
  const fresh = tasks.getByRole('listitem').filter({ hasText: flagged.fresh });
  const moved = tasks.getByRole('listitem').filter({ hasText: flagged.moved });
  await expect(fresh.getByText('חדש', { exact: true })).toBeVisible();
  await expect(moved.getByText('המועד השתנה', { exact: true })).toBeVisible();
  await expect(moved).toContainText('היה ');
  // Seen after a moment on screen; the next visit shows them plainly.
  await page.waitForResponse((r) => r.request().method() === 'POST' && !!r.request().headers()['next-action']);
  await page.reload();
  await expect(tasks.getByRole('listitem').filter({ hasText: flagged.fresh }).getByText('חדש', { exact: true })).toHaveCount(0);
  await expect(tasks.getByRole('listitem').filter({ hasText: flagged.moved }).getByText('המועד השתנה', { exact: true })).toHaveCount(0);
});

test('the board moves a card by its status select, with undo', async ({ page }) => {
  await signIn(page);
  await page.goto('/assignments');
  const title = items.overdue;
  await expect(column(page, 'לא התחלתי').locator('[data-card]').filter({ hasText: title })).toBeVisible();
  await expect(card(page, title)).toContainText('באיחור');

  await page.getByRole('combobox', { name: `מצב: ${title}` }).selectOption('in_progress');
  await expect(column(page, 'בעבודה').locator('[data-card]').filter({ hasText: title })).toBeVisible();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'בעבודה' });
  // The undo is saved after the first save, in the item's queue. A reload before its response
  // arrives would cancel it, so wait for that response and not only for the card to move back.
  const undoSaved = page.waitForResponse((r) => {
    const request = r.request();
    return request.method() === 'POST' && !!request.headers()['next-action'] && (request.postData() ?? '').includes('not_started');
  });
  await toast.getByRole('button', { name: 'בטל' }).click();
  await expect(column(page, 'לא התחלתי').locator('[data-card]').filter({ hasText: title })).toBeVisible();
  await undoSaved;
  await page.reload();
  await expect(column(page, 'לא התחלתי').locator('[data-card]').filter({ hasText: title })).toBeVisible();
});

test('the board moves a card by drag and drop, and the move is saved', async ({ page }) => {
  await signIn(page);
  await page.goto('/assignments');
  const title = items.tagged;
  // The card moves on screen before the save answers; a reload before the answer would cancel it.
  const saved = page.waitForResponse((r) => {
    const request = r.request();
    return request.method() === 'POST' && !!request.headers()['next-action'] && (request.postData() ?? '').includes('done');
  });
  await card(page, title).dragTo(column(page, 'סומנה כהושלמה'));
  await expect(column(page, 'סומנה כהושלמה').locator('[data-card]').filter({ hasText: title })).toBeVisible();
  await saved;
  await page.reload();
  await expect(column(page, 'סומנה כהושלמה').locator('[data-card]').filter({ hasText: title })).toBeVisible();
});

for (const width of [1280, 375]) {
  test(`the board has no axe violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    await page.goto('/assignments');
    await expect(page.getByRole('heading', { level: 1, name: 'מטלות' })).toBeVisible();
    await settle(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
