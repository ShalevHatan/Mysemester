import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedCalendar } from '../tests/integration/helpers/calendar';
import { seedHomeItems, type SeededHomeItems } from '../tests/integration/helpers/home-items';
import { seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';
import { settle } from './settle';

test.describe.configure({ mode: 'serial' });

let student: TestUser;
let items: SeededHomeItems;
let courseName: string;

test.beforeAll(async () => {
  student = await createTestUser('e2e-activity');
  await seedMoodleSource(student.id);
  items = await seedHomeItems(student.id);
  ({ courseName } = await seedCalendar(student.id));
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

/** Opens the course's record from the courses table. */
async function openRecord(page: Page) {
  await page.goto('/courses');
  await page.getByRole('table', { name: 'כל הקורסים' }).getByRole('link', { name: courseName }).click();
  await expect(page.getByRole('heading', { level: 1, name: courseName })).toBeVisible();
}

test('"רשום הערה" lands in the notes cube with its field focused; a note is saved, edited and deleted', async ({ page }) => {
  await signIn(page);
  await openRecord(page);
  await page.getByRole('button', { name: 'רשום הערה' }).click();
  const field = page.getByLabel('הערה חדשה');
  await expect(field).toBeFocused();
  await field.fill('לחזור על פרק 3\nלפני התרגול');
  await page.getByRole('button', { name: 'שמור הערה' }).click();
  const notes = page.getByRole('region', { name: 'הערות', exact: true });
  await expect(notes.getByText('לחזור על פרק 3')).toBeVisible();

  await notes.getByRole('button', { name: 'ערוך' }).click();
  await notes.getByLabel('עריכת הערה').fill('לחזור על פרק 4');
  await notes.getByRole('button', { name: 'שמור', exact: true }).click();
  await expect(notes.getByText('לחזור על פרק 4')).toBeVisible();
  await expect(notes.getByText('נערכה', { exact: false })).toBeVisible();

  await notes.getByRole('button', { name: 'מחק' }).click();
  await notes.getByRole('button', { name: 'כן, מחק' }).click();
  await expect(notes.getByText('עדיין אין הערות לקורס הזה.')).toBeVisible();
});

test('the activity cube records the student\'s and the sync\'s events, newest first', async ({ page }) => {
  await signIn(page);
  // A status change and a recorded practice sheet, by the student.
  await page.getByRole('button', { name: new RegExp(`^לא התחלתי, אפשרויות עבור ${items.overdue}$`) }).click();
  await page.getByRole('button', { name: 'בעבודה' }).click();
  await expect(page.locator('[data-tasks-card][data-pending]')).toHaveCount(0);

  await openRecord(page);
  const sheet = `תרגול ${Date.now() % 100000}`;
  const practice = page.getByRole('region', { name: 'מעקב תרגולים שנעשו', exact: true });
  await practice.getByLabel('שם התרגול').fill(sheet);
  await practice.getByLabel('נושא').fill('רקורסיה');
  await practice.getByRole('button', { name: 'הוסף', exact: true }).click();
  // It joins the log of practice done, with its topic.
  await expect(practice.getByRole('list', { name: 'תרגולים שנעשו' }).getByRole('listitem').filter({ hasText: sheet })).toContainText('רקורסיה');

  const log = page.getByRole('region', { name: 'פעילות', exact: true });
  await expect(log.getByText(`תרגול נרשם: ${sheet}`)).toBeVisible();
  await expect(log.getByText(`${items.overdue}: בעבודה`)).toBeVisible();
  // Items the sync added are attributed to it.
  await expect(log.getByRole('listitem').filter({ hasText: 'נוספה מ־Moodle' }).first()).toContainText('מהסנכרון');
  // Newest first: the sheet (last action) is above the status change.
  const texts = await log.getByRole('listitem').allInnerTexts();
  expect(texts.findIndex((t) => t.includes(`תרגול נרשם: ${sheet}`))).toBeLessThan(texts.findIndex((t) => t.includes(`${items.overdue}: בעבודה`)));
});

test('/activity lists events across courses with their course', async ({ page }) => {
  await signIn(page);
  await page.goto('/activity');
  await expect(page.getByRole('heading', { level: 1, name: 'פעילות אחרונה' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'פעילות בכל הקורסים' }).getByText(courseName).first()).toBeVisible();
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('the record with "כל הפעילות" open has no axe violations', async ({ page }) => {
  await signIn(page);
  await openRecord(page);
  const all = page.getByText(/^כל הפעילות \(\d+\)$/);
  if (await all.count()) await all.click();
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
