import AxeBuilder from '@axe-core/playwright';
import { settle } from './settle';
import { expect, test, type Page } from '@playwright/test';
import { seedCalendar } from '../tests/integration/helpers/calendar';
import { seedHomeItems, type SeededHomeItems } from '../tests/integration/helpers/home-items';
import { seedMoodleSource, seedYedionSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';

test.describe.configure({ mode: 'serial' });

let student: TestUser;
let items: SeededHomeItems;
let firstCourse: string;
let sheet: string;

test.beforeAll(async () => {
  student = await createTestUser('e2e-courses');
  await seedMoodleSource(student.id);
  await seedYedionSource(student.id);
  items = await seedHomeItems(student.id);
  const cal = await seedCalendar(student.id);
  firstCourse = cal.courseName;
  sheet = cal.sheet;
});

test.afterAll(async () => {
  if (student) await deleteTestUser(student.id);
});

async function signIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('מייל').fill(student.email);
  await page.getByLabel('סיסמה').fill(student.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}


test('the courses table searches live, sorts with aria-sort, and filters by state with counts', async ({ page }) => {
  await signIn(page);
  await page.getByRole('navigation').getByRole('link', { name: 'קורסים', exact: true }).first().click();
  await expect(page).toHaveURL('/courses');
  const table = page.getByRole('table', { name: 'כל הקורסים' });
  await expect(table.getByRole('row').nth(2)).toBeVisible();

  // Sort by name, then reverse.
  const nameHeader = table.getByRole('columnheader', { name: /קורס/ });
  await nameHeader.getByRole('button').click();
  await expect(nameHeader).toHaveAttribute('aria-sort', 'ascending');
  const first = await table.getByRole('rowheader').first().innerText();
  await nameHeader.getByRole('button').click();
  await expect(nameHeader).toHaveAttribute('aria-sort', 'descending');
  expect(await table.getByRole('rowheader').last().innerText()).toBe(first);

  // Live search narrows the rows and says how many.
  await page.getByLabel('חיפוש קורס').fill(firstCourse.slice(0, 5));
  await expect(page.getByRole('status')).toContainText('מתוך');
  await expect(table.getByRole('rowheader').filter({ hasText: firstCourse })).toHaveCount(1);
  await page.getByLabel('חיפוש קורס').fill('');

  // The "דורש תשומת לב" view: the seeded overdue item puts the first course there.
  await page.getByRole('button', { name: /^דורש תשומת לב \d+$/ }).click();
  await expect(page).toHaveURL(/filter=attention/);
  await expect(table.getByRole('rowheader').filter({ hasText: firstCourse })).toHaveCount(1);
});

test('the course record: key fields, Moodle link editing, tabs, and marking the next item done', async ({ page }) => {
  await signIn(page);
  await page.goto('/courses');
  await page.getByRole('table', { name: 'כל הקורסים' }).getByRole('link', { name: firstCourse }).click();
  await expect(page.getByRole('heading', { level: 1, name: firstCourse })).toBeVisible();
  await expect(page.getByText('מטלות פתוחות').first()).toBeVisible();

  // A link that is not Moodle's is refused in words; a Moodle link is saved and opens in a new tab.
  await page.getByRole('button', { name: /^(הוסף|ערוך) קישור$/ }).click();
  await page.getByLabel('קישור לקורס ב־Moodle').fill('https://evil.example/course');
  await page.getByRole('button', { name: 'שמור' }).click();
  await expect(page.getByText('זה לא קישור ל־Moodle של בראודה.', { exact: false })).toBeVisible();
  await page.getByLabel('קישור לקורס ב־Moodle').fill('https://moodle27.braude.ac.il/course/view.php?id=123');
  await page.getByRole('button', { name: 'שמור' }).click();
  const open = page.getByRole('link', { name: /פתח את הקורס ב־Moodle/ });
  await expect(open).toHaveAttribute('href', 'https://moodle27.braude.ac.il/course/view.php?id=123');
  await expect(open).toHaveAttribute('target', '_blank');

  // Tabs: keyboard moves between them and the URL keeps the choice.
  const work = page.getByRole('tab', { name: 'מטלות ומבחנים' });
  await work.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('tab', { name: 'תרגולים' })).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(/tab=sheets/);
  await expect(page.getByRole('tabpanel').getByText(sheet, { exact: true })).toBeVisible();

  // Mark the next open item done, then undo.
  await page.getByRole('tab', { name: 'מטלות ומבחנים' }).click();
  // The earliest open item is the "next": the tagged one, due an hour before the overdue one.
  await expect(page.getByRole('tabpanel').getByText(items.tagged, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'סמן את הבאה כהושלמה' }).click();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'סומנה כהושלמה' });
  await expect(toast).toBeVisible();
  await expect(page.getByRole('tabpanel').getByRole('region', { name: /מטלות פתוחות/ }).getByText(items.tagged, { exact: true })).toHaveCount(0);
  await toast.getByRole('button', { name: 'בטל' }).click();
  await expect(page.getByRole('tabpanel').getByRole('region', { name: /מטלות פתוחות/ }).getByText(items.tagged, { exact: true })).toBeVisible();
});

test('the exams page lists upcoming exams with days until each, from the Yedion', async ({ page }) => {
  await signIn(page);
  await page.goto('/exams');
  await expect(page.getByRole('heading', { level: 1, name: 'מבחנים' })).toBeVisible();
  const upcoming = page.getByRole('region', { name: /מבחנים קרובים/ });
  await expect(upcoming.getByRole('listitem').first()).toBeVisible();
  await expect(upcoming.getByText(/^(היום|מחר|בעוד \d+ ימים)$/).first()).toBeVisible();
});

for (const [path, width] of [
  ['/courses', 1280],
  ['/courses', 375],
  ['/exams', 1280],
] as const) {
  test(`${path} has no axe violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    await page.goto(path);
    await settle(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}

test('the course record has no axe violations', async ({ page }) => {
  await signIn(page);
  await page.goto('/courses');
  await page.getByRole('table', { name: 'כל הקורסים' }).getByRole('link', { name: firstCourse }).click();
  // The record's own heading (the courses page's heading stays visible until it arrives).
  await expect(page.getByRole('heading', { level: 1, name: firstCourse })).toBeVisible();
  await expect(page).toHaveTitle('רשומת קורס · הסמסטר שלי');
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
