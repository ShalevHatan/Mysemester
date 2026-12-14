import AxeBuilder from '@axe-core/playwright';
import { settle } from './settle';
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
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

const card = (page: Page) => page.getByRole('region', { name: 'מה על הפרק' });
const group = (page: Page, name: string) => card(page).getByRole('region', { name, exact: true });
const box = (page: Page, title: string) => page.getByRole('checkbox', { name: `סימון השלמה: ${title}` });
const doneButton = (page: Page) => card(page).getByRole('button', { name: /^הושלמו \(\d+\)$/ });

/** Every CSS transition (entry stagger, popover) has finished, so axe sees settled colors. */
async function settled(page: Page) {
  await settle(page);
}

/** Every save has returned (a reload would otherwise cancel one still in flight). */
async function saved(page: Page) {
  await expect(page.locator('[data-tasks-card][data-pending]')).toHaveCount(0);
}

/** "לפני שחיברת" is collapsed until opened. */
async function openPreConnection(page: Page) {
  const button = card(page).getByRole('button', { name: /^(הצג \(\d+\)|הסתר את הרשימה)$/ });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

async function expandDone(page: Page) {
  const button = doneButton(page);
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
}

test('the home shows the title, the three groups with their tags, and keeps quiz openings out', async ({ page }) => {
  await signIn(page, student);
  await expect(page.getByRole('heading', { level: 1, name: 'השבוע שלי' })).toBeVisible();
  await expect(page.getByRole('banner').or(page.locator('header')).getByRole('link', { name: 'לתכנון השבוע' }).first()).toHaveAttribute('href', '/calendar');
  // No week summary under the title: the groups in the tasks card say it.
  await expect(page.getByRole('link', { name: /^\d+ באיחור$/ })).toHaveCount(0);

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
  // Collapsed at first: a one-time cleanup, not this week's work.
  await expect(pre.getByText(items.preConnection, { exact: true })).toHaveCount(0);
  await openPreConnection(page);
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

test('Space on a done item unchecks it and focus stays in the list, never on <body>', async ({ page }) => {
  await signIn(page, student);
  await expandDone(page);
  const target = box(page, items.done);
  await target.focus();
  await page.keyboard.press('Space');
  await expect(box(page, items.done)).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  // The next done box (or "הושלמו (N)") took the moved row's place.
  await expect(page.locator(':focus')).toHaveAttribute('role', /checkbox/);
  await expect(card(page).locator(':focus')).toHaveCount(1);
  await saved(page);
});

test('the note beside the tasks opens the "לפני שחיברת" list', async ({ page }) => {
  await signIn(page, student);
  const banner = page.getByText(/^לפני שחיברת: .* סמן מה כבר הגשת\.$/).first();
  await expect(banner).toBeVisible();
  await page.getByRole('button', { name: 'לרשימה' }).click();
  await expect(page.getByRole('heading', { level: 3, name: /^לפני שחיברת:/ })).toBeFocused();
  // The note opens the collapsed list too.
  await expect(box(page, items.preConnection)).toBeVisible();
});

test('a fast double click leaves one consistent row: the last click wins', async ({ page }) => {
  await signIn(page, student);
  await openPreConnection(page);
  const target = box(page, items.preConnection);
  await target.dblclick();
  await expect(target).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('checkbox', { name: `סימון השלמה: ${items.preConnection}` })).toHaveCount(1);
  await saved(page);
  await page.reload();
  await openPreConnection(page);
  await expect(box(page, items.preConnection)).toHaveAttribute('aria-checked', 'false');
  await expect(box(page, items.preConnection)).toHaveCount(1);
});

test('a failed save puts the item back and says so', async ({ page }) => {
  await signIn(page, student);
  // Every Server Action call fails at the network.
  await page.route('**/*', (route) =>
    route.request().method() === 'POST' && route.request().headers()['next-action'] ? route.abort() : route.continue(),
  );
  await openPreConnection(page);
  const target = box(page, items.preConnection);
  await target.click();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'לא הצלחנו לשמור. נסה שוב.' })).toBeVisible();
  await expect(box(page, items.preConnection)).toHaveAttribute('aria-checked', 'false');
  await saved(page);
  await page.unroute('**/*');
  await page.reload();
  await openPreConnection(page);
  await expect(box(page, items.preConnection)).toHaveAttribute('aria-checked', 'false');
});

test('leaving the page during the fade still saves the check', async ({ page }) => {
  // Page timers are frozen, so the 200ms fade never ends on its own: only the unmount can save.
  await page.clock.install();
  await signIn(page, student);
  await openPreConnection(page);
  await expect(box(page, items.preConnection)).toBeVisible();
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  const action = page.waitForResponse((r) => r.request().method() === 'POST' && !!r.request().headers()['next-action']);
  await box(page, items.preConnection).click();
  // A client navigation unmounts the card mid-fade.
  // (The sidebar's plain links reload the page; the app router's push really unmounts the card.)
  await page.evaluate(() => (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push('/settings/sources'));
  await expect(page).toHaveURL('/settings/sources');
  await action;
  await page.clock.resume();
  await page.goto('/');
  await expandDone(page);
  await expect(box(page, items.preConnection)).toHaveAttribute('aria-checked', 'true');
});

const courses = (page: Page) => page.getByRole('region', { name: /^כל הקורסים/ });
const examChip = (page: Page) => courses(page).getByRole('button', { name: /^מבחן בחודש הקרוב \d+$/ });

test('a client navigation to ?filter=exam-month filters the courses and lands focus on their heading', async ({ page }) => {
  await signIn(page, student);
  await expect(examChip(page)).toHaveAttribute('aria-pressed', 'false');
  const withExam = Number((await examChip(page).textContent())!.match(/\d+/)![0]);

  // A link to the filter is a client navigation: the URL changes without a reload.
  await page.evaluate(() =>
    (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push('/?filter=exam-month#courses'),
  );
  await expect(page).toHaveURL(/\/\?filter=exam-month#courses$/);
  await expect(examChip(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(courses(page).getByRole('heading', { level: 2 })).toBeFocused();
  await expect(courses(page).getByRole('button', { name: /^הכול \d+$/ })).toHaveAttribute('aria-pressed', 'true');
  if (withExam > 0) {
    await expect(courses(page).locator('tbody tr')).toHaveCount(withExam);
    return;
  }
  // Nothing matches: the empty state is never a dead end.
  await expect(courses(page).getByText('אין קורסים שמתאימים לסינון.')).toBeVisible();
  await courses(page).getByRole('button', { name: 'הצג הכול' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(examChip(page)).toHaveAttribute('aria-pressed', 'false');
  // A chip with nothing behind it stays visible and announced, but inert.
  await expect(examChip(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(courses(page).locator('tbody tr')).not.toHaveCount(0);
});

test('the state chips and the exam toggle combine, and a chip press keeps the URL in step', async ({ page }) => {
  await signIn(page, student);
  const all = courses(page).getByRole('button', { name: /^הכול \d+$/ });
  const total = Number((await all.textContent())!.match(/\d+/)![0]);
  const states = courses(page).getByRole('group', { name: 'סינון לפי מצב' });
  const name = (await states.locator('button:not([aria-disabled]):not([aria-pressed="true"])').first().textContent())!;
  const chip = states.getByRole('button', { name, exact: true });
  const count = Number(name.match(/\d+$/)![0]);
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/\?filter=(attention|behind|ontrack)$/);
  await expect(courses(page).locator('tbody tr')).toHaveCount(count);
  expect(count).toBeLessThanOrEqual(total);
  // Focus stays on the chip: only an arrival at #courses moves it.
  await expect(chip).toBeFocused();
});

test('the last practice sheet shows per course; one is recorded with a topic, and a deleted one comes back with "בטל"', async ({ page }) => {
  await signIn(page, student);
  await expect(courses(page).getByRole('columnheader', { name: 'דף תרגול אחרון שנעשה' })).toBeVisible();
  const add = courses(page).getByRole('button', { name: /^הוסף דף תרגול ב/ }).first();
  const course = (await add.getAttribute('aria-label'))!.slice('הוסף דף תרגול ב'.length);
  const label = `תרגול ${Date.now() % 1000}`;
  const dialog = page.getByRole('dialog', { name: `מעקב תרגולים שנעשו · ${course}` });
  const last = courses(page).getByRole('button', { name: `דף תרגול אחרון שנעשה ב${course}: ${label}` });

  await add.click();
  await dialog.getByLabel('שם התרגול').fill(label);
  await dialog.getByLabel('נושא').fill('גבולות');
  await dialog.getByRole('button', { name: 'הוסף', exact: true }).click();
  await expect(dialog.getByRole('listitem').filter({ hasText: label })).toContainText('גבולות');
  // The column now names it, with its topic.
  await expect(last).toContainText(label);
  await expect(last).toContainText('גבולות');

  await dialog.getByRole('button', { name: `מחק ${label}` }).click();
  await expect(dialog.getByText(label, { exact: true })).toHaveCount(0);
  // The removed row took focus with it; it lands on the name field, still inside the popover.
  await expect(dialog.getByLabel('שם התרגול')).toBeFocused();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'דף התרגול נמחק' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'בטל' }).click();
  await expect(last).toBeVisible();

  // Undo kept the very same sheet: it is still there after a reload.
  await page.reload();
  await expect(last).toBeVisible();

  // Without "בטל", the delete is sent once the toast closes.
  await last.click();
  const action = page.waitForResponse((r) => r.request().method() === 'POST' && !!r.request().headers()['next-action']);
  await dialog.getByRole('button', { name: `מחק ${label}` }).click();
  await expect(toast).toBeHidden({ timeout: 10_000 });
  await action;
  await page.reload();
  await expect(courses(page).getByRole('button', { name: `הוסף דף תרגול ב${course}` })).toBeVisible();
});

test('"+ זמן לימוד": a lecture to catch up on, planned from the home page, shows in the calendar', async ({ page }) => {
  await signIn(page, student);
  const opener = page.getByRole('button', { name: '+ זמן לימוד' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'קבע זמן למידה' });
  await expect(dialog).toBeVisible();
  // Study is the default; nothing chosen is named in words.
  await expect(dialog.getByRole('radio', { name: 'לימוד', exact: true })).toBeChecked();
  await dialog.getByRole('button', { name: 'שמור' }).click();
  await expect(dialog.getByText('בחר על מה לעבוד')).toBeVisible();

  await dialog.getByText('השלמת הרצאה', { exact: true }).click();
  const target = dialog.getByLabel('של איזה קורס');
  const option = target.locator('optgroup[label="קורס (למידה כללית)"] option').first();
  const course = (await option.textContent())!;
  await target.selectOption({ value: (await option.getAttribute('value'))! });
  const detail = `הרצאה ${Date.now() % 1000}`;
  await dialog.getByLabel('נושא (לא חובה)').fill(detail);
  await dialog.getByLabel('שעות', { exact: true }).fill('1');
  await dialog.getByRole('button', { name: 'שמור' }).dblclick();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'זמן הלמידה נשמר' })).toBeVisible();
  await expect(opener).toBeFocused();
  // The home week card names it under its course, without the course's name again.
  await expect(page.getByRole('region', { name: 'על מה אני עובד בשבוע הקרוב' }).getByText(`השלמת הרצאה · ${detail}`, { exact: true })).toBeVisible();

  // It is today, with no hour: the calendar lists it once, by its full name.
  await page.goto('/calendar');
  await expect(page.getByRole('region', { name: 'היומן השבועי' }).getByRole('button', { name: new RegExp(`^השלמת הרצאה · ${detail} · `) })).toHaveCount(1);
  expect(course.length).toBeGreaterThan(0);
});

test('"+ משימה / מטלה": the type must be chosen, and a task shows with its tag', async ({ page }) => {
  await signIn(page, student);
  await page.getByRole('button', { name: '+ משימה / מטלה' }).click();
  const dialog = page.getByRole('dialog', { name: 'פריט חדש' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);

  const title = `לסכם פרק ${Date.now() % 1000}`;
  await dialog.getByLabel('שם').fill(title);
  await dialog.getByLabel('קורס').selectOption({ index: 1 });
  await dialog.getByLabel('תאריך').fill(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  await dialog.getByRole('button', { name: 'שמור' }).click();
  await expect(dialog.getByText('בחר סוג')).toBeVisible();

  await dialog.getByText('משימה', { exact: true }).click();
  await dialog.getByRole('button', { name: 'שמור' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'המשימה נוספה' })).toBeVisible();
  const row = card(page).getByRole('listitem').filter({ hasText: title });
  await expect(row.getByText('משימה', { exact: true })).toBeVisible();
});

test('"+ משימה / מטלה" with no hour: the task is due on its day, with no "23:59", and sits at the top of the day in the calendar', async ({ page }) => {
  await signIn(page, student);
  await page.getByRole('button', { name: '+ משימה / מטלה' }).click();
  const dialog = page.getByRole('dialog', { name: 'פריט חדש' });
  await expect(dialog.getByLabel('שעה (לא חובה)')).toHaveValue('');

  const title = `בלי שעה ${Date.now() % 100000}`;
  const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await dialog.getByText('משימה', { exact: true }).click();
  await dialog.getByLabel('שם').fill(title);
  await dialog.getByLabel('קורס').selectOption({ index: 1 });
  await dialog.getByLabel('תאריך').fill(day);
  await dialog.getByRole('button', { name: 'שמור' }).click();
  await expect(dialog).toBeHidden();

  const row = card(page).getByRole('listitem').filter({ hasText: title });
  await expect(row).toBeVisible();
  await expect(row).not.toContainText('23:59');

  await page.goto(`/calendar?week=${day}`);
  const week = page.getByRole('region', { name: 'היומן השבועי' });
  // In the header of its day, and nowhere on the hour grid.
  await expect(week.locator(`[data-day="${day}"]`).getByRole('list', { name: /^מועדים בלי שעה/ }).getByText(title)).toBeVisible();
  await expect(week.getByText(title)).toHaveCount(1);
});

test('an item due in a few weeks shows on the home only once it is in progress, and leaves when it is not', async ({ page }) => {
  await signIn(page, student);
  await page.getByRole('button', { name: '+ משימה / מטלה' }).click();
  const dialog = page.getByRole('dialog', { name: 'פריט חדש' });
  const title = `פרויקט ${Date.now() % 100000}`;
  await dialog.getByText('משימה', { exact: true }).click();
  await dialog.getByLabel('שם').fill(title);
  await dialog.getByLabel('קורס').selectOption({ index: 1 });
  await dialog.getByLabel('תאריך').fill(new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10));
  await dialog.getByRole('button', { name: 'שמור' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'המשימה נוספה' })).toBeVisible();
  // Not started and weeks away: not this week's business.
  await expect(card(page).getByText(title, { exact: true })).toHaveCount(0);

  // Started, on the board.
  await page.goto('/assignments');
  const started = page.waitForResponse((r) => {
    const request = r.request();
    return request.method() === 'POST' && !!request.headers()['next-action'] && (request.postData() ?? '').includes('in_progress');
  });
  await page.getByRole('combobox', { name: `מצב: ${title}` }).selectOption('in_progress');
  await started;

  await page.goto('/');
  const later = group(page, 'בעבודה, למועד מאוחר יותר');
  await expect(later.getByText(title, { exact: true })).toBeVisible();

  // Back to "לא התחלתי" from its menu: it leaves the card, and focus stays in the card.
  await later.getByRole('button', { name: `בעבודה, אפשרויות עבור ${title}` }).click();
  await page.getByRole('dialog', { name: `אפשרויות עבור ${title}` }).getByRole('button', { name: 'לא התחלתי' }).click();
  await expect(card(page).getByText(title, { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.closest('[data-tasks-card]') !== null)).toBe(true);
  await saved(page);
  await page.reload();
  await expect(card(page).getByText(title, { exact: true })).toHaveCount(0);
});

for (const [button, name] of [
  ['+ משימה / מטלה', 'פריט חדש'],
  ['+ זמן לימוד', 'קבע זמן למידה'],
] as const) {
  test(`the "${name}" dialog has no axe violations`, async ({ page }) => {
    await signIn(page, student);
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByRole('dialog', { name })).toBeVisible();
    await settled(page);
    const results = await new AxeBuilder({ page }).include('dialog').analyze();
    expect(results.violations).toEqual([]);
  });
}

test('a student with no source and no items sees the first steps', async ({ page }) => {
  await signIn(page, newcomer);
  const start = page.getByRole('region', { name: 'נתחיל לבנות את הסמסטר' });
  await expect(start).toBeVisible();
  await expect(start.getByRole('link', { name: 'חבר את המודל' })).toHaveAttribute('href', '/settings/sources');
  await expect(start.getByRole('link', { name: 'חבר את הידיעון' })).toHaveAttribute('href', '/settings/sources');
  await expect(page.getByRole('region', { name: 'מה על הפרק' })).toHaveCount(0);
  // The entry animation has ended, so axe reads the settled colors.
  await settled(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

for (const width of [1280, 375]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test(`the home has no axe violations at ${width}px, with "הושלמו" and a status menu open`, async ({ page }) => {
      await signIn(page, student);
      await expect(card(page)).toBeVisible();
      // The exam card is gone from the home; the tasks lead, then the week's plan.
      await expect(page.getByRole('region', { name: 'המבחן הקרוב' })).toHaveCount(0);
      const planFirst = await page.evaluate(() => {
        const regions = [...document.querySelectorAll('section[aria-labelledby]')].filter(
          (s) => (s as HTMLElement).offsetParent !== null,
        );
        const names = regions.map((s) => document.getElementById(s.getAttribute('aria-labelledby')!)?.textContent);
        return names.indexOf('על מה אני עובד בשבוע הקרוב') < names.indexOf('מה על הפרק');
      });
      expect(planFirst).toBe(false);
      await expect(page.getByRole('region', { name: 'על מה אני עובד בשבוע הקרוב' })).toBeVisible();
      await expect(card(page).getByRole('listitem').first()).toBeInViewport();
      await settled(page);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

      await expandDone(page);
      await card(page).getByRole('button', { name: `אפשרויות עבור ${items.tagged}` }).click();
      await expect(page.getByRole('dialog', { name: `אפשרויות עבור ${items.tagged}` })).toBeVisible();
      await settled(page);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });
  });
}
