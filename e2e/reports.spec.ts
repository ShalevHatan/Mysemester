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

async function signIn(page: Page, user: TestUser) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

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

test('scenario 10: course and semester reports agree; the summary is 4 sheets done; an empty course says so', async ({ page }) => {
  await signIn(page, student);
  await page.goto('/reports');
  const report = page.getByRole('region', { name: /^דוח מסכם/ });
  await expect(report.getByText('4 תרגולים שנעשו')).toBeVisible();
  const row = (name: string) => report.getByRole('row').filter({ has: page.getByRole('rowheader', { name }) });
  await expect(row(totals.a)).toContainText('תרגול אחד שנעשה');
  await expect(row(totals.b)).toContainText('3 תרגולים שנעשו');
  await expect(row(totals.b).getByRole('list', { name: 'התרגולים שנעשו' }).getByRole('listitem')).toHaveCount(3);
  await expect(row(totals.empty)).toContainText('טרם נרשמו תרגולים');
  await expect(report.getByText(/סנכרון אחרון מ/)).toBeVisible();

  await row(totals.b).getByRole('link', { name: totals.b }).click();
  const course = page.getByRole('region', { name: new RegExp(`^דוח קורס: ${totals.b}`) });
  await expect(course.getByText('3 תרגולים שנעשו').first()).toBeVisible();
  // The report also names them.
  await expect(course.getByRole('list', { name: 'התרגולים שנעשו' }).getByRole('listitem')).toHaveText(['דף 1', 'דף 2', 'דף 3'], { ignoreCase: true, useInnerText: true });

  // Both print in Hebrew without the app's shell.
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

test('reports and notification settings have no axe violations', async ({ page }) => {
  await signIn(page, student);
  for (const path of ['/reports', '/settings/notifications']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await settle(page);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  }
  await expect(page.getByText(/הפעל התראות במכשיר הזה|הדפדפן הזה לא תומך|חסומות/)).toBeVisible();
});
