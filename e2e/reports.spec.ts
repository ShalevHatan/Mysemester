import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedHomeItems, type SeededHomeItems } from '../tests/integration/helpers/home-items';
import { seedExamReadiness, seedPracticeTotals } from '../tests/integration/helpers/reports';
import { seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';
import { settle } from './settle';

test.describe.configure({ mode: 'serial' });

let student: TestUser;
let ready: TestUser;
let items: SeededHomeItems;
let totals: { a: string; b: string; empty: string };
let readiness: { course: string; courseId: string };

test.beforeAll(async () => {
  [student, ready] = await Promise.all([createTestUser('e2e-reports'), createTestUser('e2e-ready')]);
  await Promise.all([seedMoodleSource(student.id), seedMoodleSource(ready.id)]);
  items = await seedHomeItems(student.id);
  // Scenario 9 counts overdue reminders. The seed's items due today and tomorrow would add
  // due_tomorrow reminders depending on the time of day, so that type is off for this student.
  const off = await student.client.from('reminder_settings').insert({ reminder_type: 'due_tomorrow', enabled: false });
  if (off.error) throw off.error;
  totals = await seedPracticeTotals(student.id);
  readiness = await seedExamReadiness(ready.id);
});

test.afterAll(async () => {
  await Promise.all([student, ready].filter(Boolean).map((u) => deleteTestUser(u.id)));
});

/** Signs in through the password form. */
async function signIn(page: Page, user: TestUser) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

/** The reminders button; its name carries the count. */
const bell = (page: Page) => page.getByRole('button', { name: /^תזכורות:/ });

test('scenario 9: one reminder per overdue open item, stable across refresh; done or snoozed removes it', async ({ page }) => {
  await signIn(page, student);
  // The seed has two overdue open items: the overdue one and the tagged one.
  await expect(bell(page)).toHaveAccessibleName('תזכורות: 2');
  await page.reload();
  await expect(bell(page)).toHaveAccessibleName('תזכורות: 2');

  await bell(page).click();
  const panel = page.getByRole('dialog', { name: 'תזכורות' });
  await expect(panel.getByText(`המועד של ${items.overdue} עבר, והיא עדיין פתוחה`)).toBeVisible();
  await expect(panel.getByText('מטלה שמועדה עבר והיא עדיין פתוחה').first()).toBeVisible();

  // Snooze one until tomorrow.
  await panel.getByRole('listitem').filter({ hasText: items.tagged }).getByRole('button', { name: 'דחה למחר' }).click();
  await expect(bell(page)).toHaveAccessibleName('תזכורות: 1');

  // Mark the other done on the home page: the reason is gone.
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox', { name: `סימון השלמה: ${items.overdue}` }).press('Space');
  await expect(page.locator('[data-tasks-card][data-pending]')).toHaveCount(0);
  await page.reload();
  await expect(bell(page)).toHaveAccessibleName('תזכורות: אין');
});

/** The report is opened the way a student does: from the course's own page. */
async function openCourseReport(page: Page, name: string) {
  await page.goto('/courses');
  await page.getByRole('table', { name: 'כל הקורסים' }).getByRole('link', { name }).click();
  await page.getByRole('link', { name: 'הפק דוח קורס' }).click();
  const report = page.getByRole('region', { name: new RegExp(`^דוח קורס: ${name}`) });
  await expect(report).toBeVisible();
  return report;
}

test('scenario 10: each course report counts its own practice; an empty course says so; there is no reports screen', async ({ page }) => {
  await signIn(page, student);
  await expect(page.getByRole('navigation', { name: 'ראשי' }).getByRole('link', { name: 'דוחות' })).toHaveCount(0);
  expect((await page.goto('/reports'))?.status()).toBe(404);

  await expect((await openCourseReport(page, totals.a)).getByText('תרגול אחד שנעשה').first()).toBeVisible();
  await expect((await openCourseReport(page, totals.empty)).getByText('טרם נרשמו תרגולים').first()).toBeVisible();

  const course = await openCourseReport(page, totals.b);
  await expect(course.getByText('3 תרגולים שנעשו').first()).toBeVisible();
  await expect(course.getByText(/סנכרון אחרון מ/)).toBeVisible();
  // The report also names them.
  await expect(course.getByRole('list', { name: 'התרגולים שנעשו' }).getByRole('listitem')).toHaveText(['דף 1', 'דף 2', 'דף 3'], { ignoreCase: true, useInnerText: true });

  // It prints in Hebrew without the app's shell.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: 'ראשי' })).toBeHidden();
  await expect(course).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
});

test('scenario 12: three sheets done and an exam in five days are both in the course report', async ({ page }) => {
  await signIn(page, ready);
  await page.goto(`/reports/${readiness.courseId}`);
  await expect(page.getByText('3 תרגולים שנעשו, 5 ימים למועד א׳')).toBeVisible();
});

test('a course report and notification settings have no axe violations', async ({ page }) => {
  await signIn(page, student);
  await openCourseReport(page, totals.b);
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.goto('/settings/notifications');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await expect(page.getByText(/הפעל התראות במכשיר הזה|הדפדפן הזה לא תומך|חסומות/)).toBeVisible();
});
