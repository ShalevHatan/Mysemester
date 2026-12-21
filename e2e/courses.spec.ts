import AxeBuilder from '@axe-core/playwright';
import { settle } from './settle';
import { expect, test, type Page } from '@playwright/test';
import { formatDue } from '../src/domain/format-due';
import { seedCalendar, seedExam } from '../tests/integration/helpers/calendar';
import { seedHomeItems, type SeededHomeItems } from '../tests/integration/helpers/home-items';
import { seedMoodleSource, seedYedionSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';

test.describe.configure({ mode: 'serial' });

let student: TestUser;
let items: SeededHomeItems;
let firstCourse: string;
let sheet: string;
let examAt: string;
const EXAM_ROOM = 'בניין M, חדר 204';

test.beforeAll(async () => {
  student = await createTestUser('e2e-courses');
  await seedMoodleSource(student.id);
  await seedYedionSource(student.id);
  items = await seedHomeItems(student.id);
  const cal = await seedCalendar(student.id);
  firstCourse = cal.courseName;
  sheet = cal.sheet;
  examAt = (await seedExam(student.id, 9, EXAM_ROOM)).startsAt;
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

test('the course record: every cube on one screen, the exam cell, Moodle link editing, the tasks list, and marking the next item done', async ({ page }) => {
  await signIn(page);
  await page.goto('/courses');
  await page.getByRole('table', { name: 'כל הקורסים' }).getByRole('link', { name: firstCourse }).click();
  await expect(page.getByRole('heading', { level: 1, name: firstCourse })).toBeVisible();

  // No tabs: the three cubes are on the screen together.
  await expect(page.getByRole('tab')).toHaveCount(0);
  const tasks = page.getByRole('region', { name: 'משימות', exact: true });
  await expect(tasks).toBeVisible();
  await expect(page.getByRole('region', { name: 'הערות', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'פעילות', exact: true })).toBeVisible();

  // "ימים למבחן" says when and where.
  const examCell = page.locator('dl > div').filter({ has: page.getByText('ימים למבחן', { exact: true }) });
  await expect(examCell).toContainText(/היום|מחר|בעוד \d+ ימים/);
  await expect(examCell).toContainText(formatDue(examAt));
  await expect(examCell).toContainText(EXAM_ROOM);

  // A link that is not Moodle's is refused in words; a Moodle link is saved and opens in a new tab.
  await page.getByRole('button', { name: /^(הוסף|ערוך) קישור$/ }).click();
  await page.getByLabel('קישור לקורס ב־Moodle').fill('https://evil.example/course');
  await page.getByRole('button', { name: 'שמור', exact: true }).click();
  await expect(page.getByText('זה לא קישור ל־Moodle של בראודה.', { exact: false })).toBeVisible();
  await page.getByLabel('קישור לקורס ב־Moodle').fill('https://moodle27.braude.ac.il/course/view.php?id=123');
  await page.getByRole('button', { name: 'שמור', exact: true }).click();
  const open = page.getByRole('link', { name: /פתח את הקורס ב־Moodle/ });
  await expect(open).toHaveAttribute('href', 'https://moodle27.braude.ac.il/course/view.php?id=123');
  await expect(open).toHaveAttribute('target', '_blank');

  // One list: every row says what it is.
  const list = tasks.getByRole('list', { name: 'משימות פתוחות' });
  const taggedRow = list.getByRole('listitem').filter({ hasText: items.tagged });
  await expect(taggedRow.getByText('מטלה', { exact: true })).toBeVisible();
  // Practice is not a task: it is not in this list, and has a log of its own.
  await expect(list.getByText(sheet)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'מעקב תרגולים שנעשו', exact: true }).getByRole('listitem').filter({ hasText: sheet })).toBeVisible();

  // The filters are by type: assignments and quizzes. No practice filter any more.
  await expect(tasks.getByRole('button', { name: /^בחנים \d+$/ })).toBeVisible();
  await expect(tasks.getByRole('button', { name: /^תרגולים/ })).toHaveCount(0);
  await tasks.getByRole('button', { name: /^מטלות \d+$/ }).click();
  await expect(taggedRow).toBeVisible();
  await tasks.getByRole('button', { name: /^הכול \d+$/ }).click();
  await expect(taggedRow).toBeVisible();

  // Mark the next open item done, then undo.
  // The earliest open item is the "next": the tagged one, due an hour before the overdue one.
  await expect(taggedRow).toBeVisible();
  await page.getByRole('button', { name: 'סמן את הבאה כהושלמה' }).click();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'סומנה כהושלמה' });
  await expect(toast).toBeVisible();
  await expect(taggedRow).toHaveCount(0);
  await toast.getByRole('button', { name: 'בטל' }).click();
  await expect(taggedRow).toBeVisible();

  // "רשום הערה" lands in the notes cube's field.
  await page.getByRole('button', { name: 'רשום הערה' }).click();
  await expect(page.getByLabel('הערה חדשה')).toBeFocused();
});

test('a course that is not there is a real 404, as a page and as a report; a course that is there still opens', async ({ page }) => {
  await signIn(page);
  // A well-formed id no course has, and one that is not an id at all.
  for (const path of ['/courses/3f0c8d2e-1b7a-4c55-9e0f-6a2d4b8c1e90', '/reports/3f0c8d2e-1b7a-4c55-9e0f-6a2d4b8c1e90', '/courses/no-such-course', '/reports/no-such-course']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole('heading', { name: 'הדף הזה לא נמצא' })).toBeVisible();
  }

  // Through the courses table, the way a student gets there: the course's page loads, and so does a reload of it.
  await page.goto('/courses');
  await page.getByRole('table', { name: 'כל הקורסים' }).getByRole('link', { name: firstCourse }).click();
  await expect(page.getByRole('heading', { level: 1, name: firstCourse })).toBeVisible();
  const reloaded = await page.reload();
  expect(reloaded?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: firstCourse })).toBeVisible();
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

for (const width of [1280, 375]) {
  test(`the course record has no axe violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    await page.goto('/courses');
    await page.getByRole(width < 768 ? 'list' : 'table', { name: 'כל הקורסים' }).getByRole('link', { name: firstCourse }).click();
    // The record's own heading (the courses page's heading stays visible until it arrives).
    await expect(page.getByRole('heading', { level: 1, name: firstCourse })).toBeVisible();
    await expect(page).toHaveTitle('רשומת קורס · הסמסטר שלי');
    await settle(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });
}
