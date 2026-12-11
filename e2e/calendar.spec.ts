import AxeBuilder from '@axe-core/playwright';
import { settle } from './settle';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDays } from '../src/domain/calendar';
import { seedCalendar, seedClassSeries, type SeededCalendar } from '../tests/integration/helpers/calendar';
import { seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';

// Acceptance scenarios 6 (weekly planning), 7 (calendar and availability) and 8 (study summary).
test.describe.configure({ mode: 'serial' });

let student: TestUser;
let other: TestUser;
let seed: SeededCalendar;

test.beforeAll(async () => {
  [student, other] = await Promise.all([createTestUser('e2e-cal'), createTestUser('e2e-cal-other')]);
  await seedMoodleSource(student.id);
  seed = await seedCalendar(student.id);
});

test.afterAll(async () => {
  await Promise.all([student, other].filter(Boolean).map((u) => deleteTestUser(u.id)));
});

async function signIn(page: Page, user: TestUser) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The option that plans study for the course itself (not one of its assignments). */
const courseTarget = () => new RegExp(`^${esc(seed.courseName)}$`);
const grid = (page: Page) => page.getByRole('region', { name: 'היומן השבועי' });
const shortDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${m}`;
};
/** The header cell of a day in the week grid ("למידה: N ש׳"). */
const dayTotal = (page: Page, day: string) => grid(page).locator(`[data-day="${day}"]`).getByText(/^למידה: /);

async function openWeek(page: Page) {
  await page.goto(`/calendar?week=${seed.days[0]}`);
  await expect(page.getByRole('heading', { level: 1, name: 'יומן' })).toBeVisible();
}

async function fill(dialog: Locator, values: { target?: RegExp; day: string; hours: string; minutes?: string; start?: string }) {
  if (values.target) {
    const select = dialog.getByLabel('על מה לעבוד');
    const option = select.locator('option').filter({ hasText: values.target }).first();
    await select.selectOption({ value: (await option.getAttribute('value'))! });
  }
  await dialog.getByLabel('יום').fill(values.day);
  await dialog.getByLabel('שעות', { exact: true }).fill(values.hours);
  await dialog.getByLabel('דקות').selectOption(values.minutes ?? '0');
  if (values.start !== undefined) await dialog.getByLabel('שעת התחלה (לא חובה)').fill(values.start);
}

async function planStudy(page: Page, values: Parameters<typeof fill>[1]) {
  await page.getByRole('button', { name: '+ זמן למידה' }).click();
  const dialog = page.getByRole('dialog', { name: 'קבע זמן למידה' });
  await fill(dialog, values);
  await dialog.getByRole('button', { name: 'שמור' }).click();
  return dialog;
}

test('scenario 6: an assignment over two days and course study on one; moving the course study updates both days, not the due date', async ({ page }) => {
  await signIn(page, student);
  await openWeek(page);
  const [, mon, tue, wed] = seed.days;

  await planStudy(page, { target: new RegExp(seed.assignment), day: mon, hours: '2' });
  await expect(page.getByRole('dialog', { name: 'קבע זמן למידה' })).toBeHidden();
  await planStudy(page, { target: new RegExp(seed.assignment), day: tue, hours: '4' });
  await expect(page.getByRole('dialog', { name: 'קבע זמן למידה' })).toBeHidden();
  await planStudy(page, { target: courseTarget(), day: tue, hours: '1' });
  await expect(page.getByRole('dialog', { name: 'קבע זמן למידה' })).toBeHidden();

  await expect(dayTotal(page, mon)).toHaveText('למידה: 2 ש׳');
  await expect(dayTotal(page, tue)).toHaveText('למידה: 5 ש׳');

  // Move the course study from Tuesday to Wednesday.
  await grid(page).getByRole('button', { name: new RegExp(`^${esc(seed.courseName)}`) }).click();
  const edit = page.getByRole('dialog', { name: 'זמן למידה' });
  await edit.getByLabel('יום').fill(wed);
  await edit.getByRole('button', { name: 'שמור' }).click();
  await expect(edit).toBeHidden();
  await expect(dayTotal(page, tue)).toHaveText('למידה: 4 ש׳');
  await expect(dayTotal(page, wed)).toHaveText('למידה: 1 ש׳');

  // The due date is still Thursday 23:59, managed apart from the plan.
  await expect(grid(page).getByRole('listitem', { name: new RegExp(`^${seed.assignment}, הגשה · .*, חמישי ${shortDate(seed.days[4])} 23:59$`) })).toHaveCount(1);
});

test('scenario 7: a weekly shift, one occurrence moved; the overlap shows at the new hours; the series ends on its date', async ({ page }) => {
  await signIn(page, student);
  await openWeek(page);
  const [sun, , , , thu] = seed.days;

  await page.getByRole('button', { name: '+ חסימה' }).click();
  const block = page.getByRole('dialog', { name: 'חסום זמן אישי' });
  await block.getByLabel('כותרת (לא חובה)').fill('משמרת');
  await block.getByLabel('יום').fill(sun);
  await block.getByLabel('משעה').fill('16:00');
  await block.getByLabel('עד שעה').fill('20:00');
  await block.getByLabel('חוזר כל שבוע').check();
  // The series ends two weeks after its first day.
  const end = new Date(Date.parse(`${sun}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
  await block.getByLabel('עד תאריך').fill(end);
  await block.getByRole('button', { name: 'שמור' }).click();
  await expect(block).toBeHidden();
  await expect(grid(page).getByRole('button', { name: /^משמרת 16:00–20:00 ?, חסימה, ראשון/ })).toBeVisible();

  // Move this week's occurrence to Thursday 10:00–12:00.
  await grid(page).getByRole('button', { name: /^משמרת 16:00–20:00 ?, חסימה, ראשון/ }).click();
  const occ = page.getByRole('dialog', { name: 'משמרת' });
  await occ.getByLabel('יום').fill(thu);
  await occ.getByLabel('משעה').fill('10:00');
  await occ.getByLabel('עד שעה').fill('12:00');
  await occ.getByRole('button', { name: 'הזז את המופע' }).click();
  await expect(occ).toBeHidden();
  await expect(grid(page).getByRole('button', { name: /^משמרת 10:00–12:00 ?, חסימה, חמישי/ })).toBeVisible();

  // Planning study at the new hours reports the overlap.
  await page.getByRole('button', { name: '+ זמן למידה' }).click();
  const dialog = page.getByRole('dialog', { name: 'קבע זמן למידה' });
  await fill(dialog, { target: courseTarget(), day: thu, hours: '1', start: '11:00' });
  await dialog.getByRole('button', { name: 'שמור' }).click();
  await expect(dialog.getByRole('alert')).toContainText('הזמן הזה חופף ל:');
  await expect(dialog.getByRole('alert')).toContainText('משמרת');
  await expect(dialog.getByRole('alert')).toContainText('10:00–12:00');
  await dialog.getByRole('button', { name: 'ביטול' }).click();

  // The next weeks keep 16:00, and the series stops after its last date.
  await page.goto(`/calendar?week=${new Date(Date.parse(`${sun}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10)}`);
  await expect(grid(page).getByRole('button', { name: /^משמרת 16:00–20:00 ?, חסימה, ראשון/ })).toBeVisible();
  await page.goto(`/calendar?week=${new Date(Date.parse(`${sun}T00:00:00Z`) + 21 * 86_400_000).toISOString().slice(0, 10)}`);
  await expect(grid(page).getByRole('button', { name: /^משמרת \d/ })).toHaveCount(0);
});

test('scenario 8: 90 minutes at a set time stay 90 after a private block; another student cannot see the block', async ({ page }) => {
  await signIn(page, student);
  await openWeek(page);
  const sat = seed.days[6];

  await planStudy(page, { target: new RegExp(seed.assignment), day: sat, hours: '1', minutes: '30', start: '09:00' });
  await expect(page.getByRole('dialog', { name: 'קבע זמן למידה' })).toBeHidden();
  await expect(dayTotal(page, sat)).toHaveText('למידה: 1.5 ש׳');

  await page.getByRole('button', { name: '+ חסימה' }).click();
  const block = page.getByRole('dialog', { name: 'חסום זמן אישי' });
  await block.getByLabel('כותרת (לא חובה)').fill('רופא');
  await block.getByLabel('יום').fill(sat);
  await block.getByLabel('משעה').fill('13:00');
  await block.getByLabel('עד שעה').fill('14:00');
  await block.getByRole('button', { name: 'שמור' }).click();
  await expect(block).toBeHidden();
  await expect(dayTotal(page, sat)).toHaveText('למידה: 1.5 ש׳');

  await page.getByRole('button', { name: 'יציאה' }).click();
  // Signing out is a request of its own: going to /login before it lands would bounce back home.
  await expect(page).toHaveURL(/\/login/);
  await signIn(page, other);
  await openWeek(page);
  await expect(page.getByText('רופא')).toHaveCount(0);
});

test('the week plan shows on the home page with its total', async ({ page }) => {
  await signIn(page, student);
  await expect(page.getByRole('region', { name: 'על מה אני עובד בשבוע הקרוב' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'לתכנון השבוע' }).first()).toHaveAttribute('href', '/calendar');
  await expect(page.getByRole('region', { name: 'על מה אני עובד בשבוע הקרוב' }).getByRole('link', { name: 'לתכנון השבוע' })).toHaveAttribute('href', /^\/calendar\?week=\d{4}-\d{2}-\d{2}$/);
});

test('the week shows each course in its own color, with a legend, and a due label at its hour', async ({ page }) => {
  await signIn(page, student);
  await openWeek(page);
  await expect(page.getByRole('list', { name: 'צבעי הקורסים' }).getByText(seed.courseName, { exact: true })).toBeVisible();
  const due = grid(page).getByRole('listitem', { name: new RegExp(`^${seed.assignment}, הגשה`) });
  await expect(due).toBeVisible();
  await expect(due).toContainText('הגשה');
  await expect(due).toContainText('23:59');
});

test('the month view shows the due date on its day, and a day opens its week', async ({ page }) => {
  await signIn(page, student);
  await openWeek(page);
  const thu = seed.days[4];
  await page.getByRole('navigation', { name: 'תצוגת היומן' }).getByRole('link', { name: 'חודש', exact: true }).click();
  await expect(page).toHaveURL(/view=month/);
  await page.goto(`/calendar?view=month&month=${thu.slice(0, 7)}`);
  const month = page.getByRole('region', { name: 'היומן החודשי' });
  await expect(month.locator(`[data-day="${thu}"]`).getByRole('listitem', { name: new RegExp(`^${seed.assignment}, הגשה`) })).toBeVisible();
  await month.locator(`[data-day="${thu}"]`).getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`week=${thu}`));
  await expect(grid(page)).toBeVisible();
});

test('a class from the Yedion is removed from the calendar: one meeting, then the whole series, and "החזר" brings it back', async ({ page }) => {
  // Seeded here, not for the whole file: the scenarios above find the course's study time by name.
  await seedClassSeries(student.id, seed.days);
  await signIn(page, student);
  await openWeek(page);
  const nextWeek = `/calendar?week=${addDays(seed.days[0], 7)}`;
  const lecture = () => grid(page).getByRole('button', { name: /ידיעון/ });
  const removed = page.getByRole('list', { name: 'שיעורים שהוסרו מהיומן' });
  await expect(lecture()).toHaveCount(1);
  await expect(page.getByText(/^הוסרו מהיומן/)).toHaveCount(0);

  // One meeting: the next week keeps its own.
  await lecture().click();
  const dialog = page.getByRole('dialog', { name: seed.courseName });
  await expect(dialog).toContainText('10:00–12:00');
  await settle(page);
  expect((await new AxeBuilder({ page }).include('dialog').analyze()).violations).toEqual([]);
  await dialog.getByRole('button', { name: 'הסר את המפגש הזה' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'המפגש הוסר מהיומן' })).toBeVisible();
  await expect(lecture()).toHaveCount(0);
  await page.getByText(/^הוסרו מהיומן/).click();
  await expect(removed.getByRole('listitem')).toHaveCount(1);
  await expect(removed).toContainText(`המפגש של ${shortDate(seed.days[2])}`);

  // The whole series, from the next week's meeting: it replaces the single removal.
  await page.goto(nextWeek);
  await expect(lecture()).toHaveCount(1);
  await lecture().click();
  await dialog.getByRole('button', { name: 'הסר את כל המפגשים' }).click();
  await dialog.getByRole('button', { name: 'כן, הסר את כולם' }).click();
  await expect(dialog).toBeHidden();
  await expect(lecture()).toHaveCount(0);
  await page.getByText(/^הוסרו מהיומן/).click();
  await expect(removed.getByRole('listitem')).toHaveCount(1);
  await expect(removed).toContainText('כל המפגשים');

  // "החזר": both meetings are back.
  await removed.getByRole('button', { name: /^החזר/ }).click();
  await expect(lecture()).toHaveCount(1);
  await expect(page.getByText(/^הוסרו מהיומן/)).toHaveCount(0);
  await openWeek(page);
  await expect(lecture()).toHaveCount(1);
});

for (const width of [1280, 375]) {
  test(`the month view has no axe violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, student);
    await page.goto(`/calendar?view=month&month=${seed.days[4].slice(0, 7)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'יומן' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'מעבר בין חודשים' })).toBeVisible();
    await settle(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary}`).join(' | ')}`)).toEqual([]);
  });
}

for (const width of [1280, 375]) {
  test(`the calendar has no axe violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page, student);
    await openWeek(page);
    await settle(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary}`).join(' | ')}`)).toEqual([]);
  });
}
