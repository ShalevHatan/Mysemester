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
  await expect(page.getByRole('heading', { level: 1, name: 'הקורסים שלי' })).toBeVisible();
  await expect(page.getByRole('banner').or(page.locator('header')).getByRole('link', { name: 'לתכנון השבוע' }).first()).toHaveAttribute('href', '/calendar');
  // The week in one line under the title, each count leading to its group in the tasks card.
  const overdueCount = page.getByRole('link', { name: '2 באיחור', exact: true });
  await expect(overdueCount).toHaveAttribute('href', '#tasks-overdue');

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

test('a course without sheets offers to add one, and a deleted sheet comes back with "בטל"', async ({ page }) => {
  await signIn(page, student);
  // No empty 0/0 bars.
  await expect(courses(page).getByRole('button', { name: /^0\/0/ })).toHaveCount(0);
  const add = courses(page).getByRole('button', { name: /^הוסף דף תרגול ב/ }).first();
  const course = (await add.getAttribute('aria-label'))!.slice('הוסף דף תרגול ב'.length);
  const label = `דף ${Date.now() % 1000}`;
  const dialog = page.getByRole('dialog', { name: `דפי תרגול · ${course}` });
  const progress = courses(page).getByRole('button', { name: `0/1, סגרת 0 מתוך 1 דפים ב${course}` });

  await add.click();
  await dialog.getByLabel('שם הדף').fill(label);
  await dialog.getByRole('button', { name: 'הוסף', exact: true }).click();
  await expect(dialog.getByRole('checkbox', { name: `סגור: ${label}` })).toBeVisible();

  await dialog.getByRole('button', { name: `מחק ${label}` }).click();
  await expect(dialog.getByText(label, { exact: true })).toHaveCount(0);
  // The removed row took focus with it; it lands on the name field, still inside the popover.
  await expect(dialog.getByLabel('שם הדף')).toBeFocused();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: 'דף התרגול נמחק' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'בטל' }).click();
  await expect(progress).toBeVisible();

  // Undo kept the very same sheet: it is still there after a reload.
  await page.reload();
  await expect(progress).toBeVisible();

  // Without "בטל", the delete is sent once the toast closes.
  await progress.click();
  const action = page.waitForResponse((r) => r.request().method() === 'POST' && !!r.request().headers()['next-action']);
  await dialog.getByRole('button', { name: `מחק ${label}` }).click();
  await expect(toast).toBeHidden({ timeout: 10_000 });
  await action;
  await page.reload();
  await expect(courses(page).getByRole('button', { name: `הוסף דף תרגול ב${course}` })).toBeVisible();
});

test('each count in the header jumps to its own group', async ({ page }) => {
  await signIn(page, student);
  await page.getByRole('link', { name: /^\d+ באיחור$/ }).click();
  await expect(page).toHaveURL(/#tasks-overdue$/);
  await expect(group(page, 'באיחור')).toBeInViewport();
});

test('"+ מטלה": add an assignment with a topic, edit it, a double save adds one row, and delete it', async ({ page }) => {
  await signIn(page, student);
  const opener = page.getByRole('button', { name: '+ מטלה' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'הוספת מטלה' });
  await expect(dialog).toBeVisible();
  // A shortcut for assignments only: quizzes arrive from the sync.
  await expect(dialog.getByRole('radio')).toHaveCount(0);

  // Field errors, in place, and focus on the first one.
  await dialog.getByRole('button', { name: 'שמור' }).click();
  await expect(dialog.getByText('צריך שם')).toBeVisible();
  await expect(dialog.getByText('בחר תאריך')).toBeVisible();
  await expect(dialog.getByLabel('שם')).toBeFocused();

  const title = `ידני ${Date.now()}`;
  const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(Date.now() + 86_400_000));
  await dialog.getByLabel('שם').fill(title);
  await dialog.getByLabel('קורס').selectOption({ index: 1 });
  await dialog.getByLabel('נושא (לא חובה)').fill('רקורסיה');
  await dialog.getByLabel('תאריך').fill(tomorrow);
  await dialog.getByRole('button', { name: 'שמור' }).dblclick();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'המטלה נוספה' })).toBeVisible();
  await expect(opener).toBeFocused();

  const row = card(page).getByRole('listitem').filter({ hasText: title });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('מועד ידני');
  await expect(row).toContainText('רקורסיה');
  await page.reload();
  await expect(card(page).getByRole('listitem').filter({ hasText: title })).toHaveCount(1);

  await page.getByRole('button', { name: new RegExp(`^לא התחלתי, אפשרויות עבור ${title}$`) }).click();
  await page.getByRole('button', { name: 'ערוך' }).click();
  const edit = page.getByRole('dialog', { name: 'עריכת פריט' });
  await expect(edit.getByLabel('שם')).toHaveValue(title);
  await expect(edit.getByLabel('נושא (לא חובה)')).toHaveValue('רקורסיה');
  await edit.getByLabel('שם').fill(`${title} ב`);
  await edit.getByRole('button', { name: 'שמור' }).click();
  await expect(card(page).getByText(`${title} ב`, { exact: true })).toBeVisible();

  await page.getByRole('button', { name: new RegExp(`^לא התחלתי, אפשרויות עבור ${title} ב$`) }).click();
  await page.getByRole('button', { name: 'ערוך' }).click();
  await page.getByRole('dialog', { name: 'עריכת פריט' }).getByRole('button', { name: 'מחק' }).click();
  await expect(card(page).getByText(`${title} ב`, { exact: true })).toHaveCount(0);
});

test('"+ תרגול": add a practice sheet with a course and a topic, and a double save adds one sheet', async ({ page }) => {
  await signIn(page, student);
  const opener = page.getByRole('button', { name: '+ תרגול' });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'הוספת תרגול' });
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: 'שמור' }).click();
  await expect(dialog.getByText('צריך שם')).toBeVisible();
  await expect(dialog.locator('span').filter({ hasText: 'בחר קורס' })).toBeVisible();
  await expect(dialog.getByLabel('שם')).toBeFocused();

  const label = `דף ${Date.now()}`;
  await dialog.getByLabel('שם').fill(label);
  await dialog.getByLabel('קורס').selectOption({ index: 1 });
  const course = (await dialog.getByLabel('קורס').locator('option:checked').textContent())!;
  await dialog.getByLabel('נושא (לא חובה)').fill('גבולות');
  await dialog.getByRole('button', { name: 'שמור' }).dblclick();
  await expect(dialog).toBeHidden();
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'התרגול נוסף' })).toBeVisible();
  await expect(opener).toBeFocused();

  await page.goto('/courses');
  await page.getByRole('link', { name: course, exact: true }).first().click();
  await page.getByRole('tab', { name: 'תרגולים' }).click();
  const panel = page.getByRole('tabpanel');
  await expect(panel.getByText(label, { exact: true })).toHaveCount(1);
  await expect(panel.getByRole('listitem').filter({ hasText: label })).toContainText('גבולות');
});

for (const [button, name] of [
  ['+ מטלה', 'הוספת מטלה'],
  ['+ תרגול', 'הוספת תרגול'],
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
        return names.indexOf('על מה אני עובד השבוע') < names.indexOf('מה על הפרק');
      });
      expect(planFirst).toBe(false);
      await expect(page.getByRole('region', { name: 'על מה אני עובד השבוע' })).toBeVisible();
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
