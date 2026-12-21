import AxeBuilder from '@axe-core/playwright';
import { pickDate } from './date-field';
import { settle } from './settle';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDays } from '../src/domain/calendar';
import { jerusalemDay } from '../src/domain/jerusalem-day';
import { seedCalendar, seedClassSeries, seedExam, type SeededCalendar } from '../tests/integration/helpers/calendar';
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

/** Signs in through the password form. */
async function signIn(page: Page, user: TestUser) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  await expect(page).toHaveURL('/');
}

/** Text made safe to put inside a RegExp. */
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The option that plans study for the course itself (not one of its assignments). */
const courseTarget = () => new RegExp(`^${esc(seed.courseName)}$`);
/** The week grid. */
const grid = (page: Page) => page.getByRole('region', { name: 'היומן השבועי' });
/** "2026-12-01" -> "1.12". */
const shortDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${m}`;
};
/** The header cell of a day in the week grid ("למידה: N ש׳"). */
const dayTotal = (page: Page, day: string) => grid(page).locator(`[data-day="${day}"]`).getByText(/^למידה: /);

/** Opens the seeded week. */
async function openWeek(page: Page) {
  await page.goto(`/calendar?week=${seed.days[0]}`);
  await expect(page.getByRole('heading', { level: 1, name: 'יומן' })).toBeVisible();
}

/** Fills the study-time form; `target` picks what to work on by its option's text. */
async function fill(dialog: Locator, values: { target?: RegExp; day: string; hours: string; minutes?: string; start?: string }) {
  if (values.target) {
    const select = dialog.getByLabel('על מה לעבוד');
    const option = select.locator('option').filter({ hasText: values.target }).first();
    await select.selectOption({ value: (await option.getAttribute('value'))! });
  }
  await pickDate(dialog, 'יום', values.day);
  await dialog.getByLabel('שעות', { exact: true }).fill(values.hours);
  await dialog.getByLabel('דקות').selectOption(values.minutes ?? '0');
  if (values.start !== undefined) await dialog.getByLabel('שעת התחלה (לא חובה)').selectOption(values.start);
}

/** "+ זמן למידה", filled and saved. Returns the dialog. */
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
  await pickDate(edit, 'יום', wed);
  await edit.getByRole('button', { name: 'שמור' }).click();
  await expect(edit).toBeHidden();
  await expect(dayTotal(page, tue)).toHaveText('למידה: 4 ש׳');
  await expect(dayTotal(page, wed)).toHaveText('למידה: 1 ש׳');

  // The due date is still Thursday 23:59, managed apart from the plan.
  await expect(grid(page).getByRole('listitem', { name: new RegExp(`^${seed.assignment}, הגשה · .*, חמישי ${shortDate(seed.days[4])} 23:59$`) })).toHaveCount(1);
});

test('scenario 7: a weekly shift, one occurrence moved; the overlap shows at the new hours; the series ends on its date', async ({ page }) => {
  // The whole grid in view: the occurrence is dragged.
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);
  const [sun, , , , thu] = seed.days;

  await page.getByRole('button', { name: '+ זמן תפוס' }).click();
  const block = page.getByRole('dialog', { name: 'זמן תפוס' });
  await block.getByLabel('כותרת (לא חובה)').fill('משמרת');
  await pickDate(block, 'יום', sun);
  await block.getByLabel('משעה').selectOption('16:00');
  // Two hours: a drag keeps the length, and the scenarios below find this week's meeting at 10:00–12:00.
  await block.getByLabel('עד שעה').selectOption('18:00');
  await block.getByLabel('חוזר כל שבוע').check();
  // The series ends two weeks after its first day.
  const end = new Date(Date.parse(`${sun}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
  await pickDate(block, 'עד תאריך', end);
  await block.getByRole('button', { name: 'שמור' }).click();
  await expect(block).toBeHidden();
  await expect(grid(page).getByRole('button', { name: /^משמרת מ־16:00 עד 18:00 ?, זמן תפוס, ראשון/ })).toBeVisible();

  // With a mouse, a meeting is moved by dragging it: its dialog cancels it or deletes the series, and says so.
  await grid(page).getByRole('button', { name: /^משמרת מ־16:00 עד 18:00 ?, זמן תפוס, ראשון/ }).click();
  const occ = page.getByRole('dialog', { name: 'משמרת' });
  await expect(occ.getByRole('button', { name: 'בטל את המופע' })).toBeVisible();
  await expect(occ.getByText('גרור אותו בלוח')).toBeVisible();
  await expect(occ.getByRole('button', { name: 'הזז את המופע' })).toHaveCount(0);
  await expect(occ.getByLabel('משעה')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(occ).toBeHidden();

  // Move this week's occurrence to Thursday 10:00–12:00.
  await drag(page, grid(page).getByRole('button', { name: /^משמרת מ־16:00 עד 18:00 ?, זמן תפוס, ראשון/ }), { day: thu, dy: -6 * HOUR });
  await expect(grid(page).getByRole('button', { name: /^משמרת מ־10:00 עד 12:00 ?, זמן תפוס, חמישי/ })).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום חמישי 10:00')).toBeVisible();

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
  await expect(grid(page).getByRole('button', { name: /^משמרת מ־16:00 עד 18:00 ?, זמן תפוס, ראשון/ })).toBeVisible();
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

  await page.getByRole('button', { name: '+ זמן תפוס' }).click();
  const block = page.getByRole('dialog', { name: 'זמן תפוס' });
  await block.getByLabel('כותרת (לא חובה)').fill('רופא');
  await pickDate(block, 'יום', sat);
  await block.getByLabel('משעה').selectOption('13:00');
  await block.getByLabel('עד שעה').selectOption('14:00');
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

// Dragging in the week grid. 44 is HOUR_PX in CalendarView.
const HOUR = 44;
/** A range the way a screen reader hears it: "13:00–14:00" is "מ־13:00 עד 14:00". */
const spoken = (range: string) => range.replace(/^(.+)–(.+)$/, 'מ־$1 עד $2');
/** The seeded busy block ("רופא") at a given range and day, by its spoken name. */
const doctor = (page: Page, range: string, day: string) => grid(page).getByRole('button', { name: new RegExp(`^רופא ${spoken(range)} ?, זמן תפוס, ${day}`) });
/** The toast that shows `text`. */
const toastOf = (page: Page, text: string | RegExp) => page.locator('[data-sonner-toast]').filter({ hasText: text });

/** Presses the middle of `from`, moves `dy` pixels (into `day`'s column when given), and releases unless told not to. */
async function drag(page: Page, from: Locator, to: { day?: string; dy?: number; release?: boolean }) {
  // Hovering waits until the block stands still: a save that just landed redraws it.
  await from.hover();
  const box = (await from.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const col = to.day ? (await grid(page).locator(`[data-col="${to.day}"]`).boundingBox())! : null;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(col ? col.x + col.width / 2 : x, y + (to.dy ?? 0), { steps: 8 });
  if (to.release !== false) await page.mouse.up();
}

test('dragging moves a block and study time to another day and hour, names what it overlaps, and "בטל" puts it back', async ({ page }) => {
  // The whole grid in view: mouse positions are relative to the viewport.
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);
  const [, , , , , fri, sat] = seed.days;
  const undo = () => page.locator('[data-sonner-toast]').getByRole('button', { name: 'בטל' }).click();

  // Another day, two hours earlier.
  await drag(page, doctor(page, '13:00–14:00', 'שבת'), { day: fri, dy: -2 * HOUR });
  await expect(doctor(page, '11:00–12:00', 'שישי')).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום שישי 11:00')).toBeVisible();
  await undo();
  await expect(doctor(page, '13:00–14:00', 'שבת')).toBeVisible();
  // The whole toast: it stays after "בטל" was pressed, and offers no second "בטל".
  await expect(toastOf(page, 'ההזזה בוטלה')).toHaveText('ההזזה בוטלה');

  // Onto the study time of 09:00–10:30: saved at once, and the toast names it.
  await drag(page, doctor(page, '13:00–14:00', 'שבת'), { dy: -3.5 * HOUR });
  await expect(doctor(page, '09:30–10:30', 'שבת')).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום שבת 09:30')).toContainText(`חופף ל: ${seed.assignment}`);
  await undo();
  await expect(doctor(page, '13:00–14:00', 'שבת')).toBeVisible();

  // Released above the grid: the day under the pointer, at the grid's first hour.
  await drag(page, doctor(page, '13:00–14:00', 'שבת'), { day: fri, dy: -(7.5 * HOUR + 60) });
  await expect(doctor(page, '06:00–07:00', 'שישי')).toBeVisible();
  await undo();
  await expect(doctor(page, '13:00–14:00', 'שבת')).toBeVisible();

  // Study time with a topic, sideways only: the hour and the topic stay, and the daily totals follow.
  const study = (day: string) => grid(page).getByRole('button', { name: new RegExp(`^${esc(seed.assignment)}.* מ־09:00 עד 10:30 ?, למידה, ${day}`) });
  await study('שבת').click();
  const edit = page.getByRole('dialog', { name: 'זמן למידה' });
  await edit.getByLabel('נושא (לא חובה)').fill('פרק 3');
  await edit.getByRole('button', { name: 'שמור' }).click();
  await expect(edit).toBeHidden();
  await expect(study('שבת')).toContainText('פרק 3');
  await drag(page, study('שבת'), { day: fri });
  // The totals come from the server, so what follows them is what was saved.
  await expect(dayTotal(page, fri)).toHaveText('למידה: 1.5 ש׳');
  await expect(dayTotal(page, sat)).toHaveText('למידה: 0 ש׳');
  await expect(study('שישי')).toContainText('פרק 3');
  await undo();
  await expect(dayTotal(page, sat)).toHaveText('למידה: 1.5 ש׳');
  await expect(study('שבת')).toContainText('פרק 3');
});

test('dragging one meeting of a weekly block moves that meeting only', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);
  const shift = (range: string, day: string) => grid(page).getByRole('button', { name: new RegExp(`^משמרת ${spoken(range)} ?, זמן תפוס, ${day}`) });

  // This week's meeting (moved to Thursday 10:00 in scenario 7), two hours later.
  await drag(page, shift('10:00–12:00', 'חמישי'), { dy: 2 * HOUR });
  await expect(shift('12:00–14:00', 'חמישי')).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום חמישי 12:00')).toBeVisible();

  // The next week's meeting keeps the series' day and hours.
  await page.goto(`/calendar?week=${addDays(seed.days[0], 7)}`);
  await expect(shift('16:00–18:00', 'ראשון')).toBeVisible();

  // It was saved, and it is dragged back.
  await openWeek(page);
  await drag(page, shift('12:00–14:00', 'חמישי'), { dy: -2 * HOUR });
  await expect(shift('10:00–12:00', 'חמישי')).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום חמישי 10:00')).toBeVisible();
});

test('on a phone, where nothing is dragged, the dialog still moves one meeting of a weekly block', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, student);
  await openWeek(page);
  const day = page.getByRole('region', { name: 'היומן לפי יום' });
  await day.getByRole('group', { name: 'בחר יום' }).getByRole('button', { name: /חמישי/ }).click();
  await day.getByRole('button', { name: /^משמרת/ }).click();
  const occ = page.getByRole('dialog', { name: 'משמרת' });
  const row = day.getByRole('listitem').filter({ hasText: 'משמרת' });
  await expect(occ.getByText('גרור אותו בלוח')).toBeHidden();
  await occ.getByLabel('משעה').selectOption('12:00');
  await occ.getByLabel('עד שעה').selectOption('14:00');
  await occ.getByRole('button', { name: 'הזז את המופע' }).click();
  await expect(occ).toBeHidden();
  await expect(row).toContainText('12:00–14:00');

  // And back, for the scenarios below.
  await day.getByRole('button', { name: /^משמרת/ }).click();
  await occ.getByLabel('משעה').selectOption('10:00');
  await occ.getByLabel('עד שעה').selectOption('12:00');
  await occ.getByRole('button', { name: 'הזז את המופע' }).click();
  await expect(occ).toBeHidden();
  await expect(row).toContainText('10:00–12:00');
});

test('a drag that saves nothing: back on the same slot, Escape, a failed save; Enter and a click still open the block', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);
  const fri = seed.days[5];
  const home = doctor(page, '13:00–14:00', 'שבת');
  const dialog = page.getByRole('dialog', { name: 'רופא' });

  // Back on the same slot.
  await home.hover();
  const box = (await home.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + HOUR, { steps: 4 });
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(home).toBeVisible();
  await expect(dialog).toBeHidden();

  // Escape in the middle of a drag.
  await drag(page, home, { day: fri, dy: -2 * HOUR, release: false });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(home).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(toastOf(page, /הועבר/)).toHaveCount(0);

  // Enter right behind a drag's release is the keyboard's click, not the drag's: it opens the block.
  await drag(page, home, { day: fri, dy: -2 * HOUR, release: false });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // After a drag, the keyboard and a plain click still open the block.
  await home.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await home.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  // The save fails (no network): the block returns, with a message, and the page stays.
  await page.route('**/calendar**', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await drag(page, home, { day: fri, dy: -2 * HOUR });
  await expect(toastOf(page, 'לא הצלחנו להזיז. נסה שוב.')).toBeVisible();
  await expect(home).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'יומן' })).toBeVisible();
  await page.unroute('**/calendar**');
});

test('a block dragged under the grid lands on the last hours a block can have, and saves', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);

  // A block cannot end at 24:00, so 23:45 is its last end.
  await drag(page, doctor(page, '13:00–14:00', 'שבת'), { dy: 11 * HOUR });
  await expect(doctor(page, '22:45–23:45', 'שבת')).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום שבת 22:45')).toBeVisible();
  await page.locator('[data-sonner-toast]').getByRole('button', { name: 'בטל' }).click();
  await expect(doctor(page, '13:00–14:00', 'שבת')).toBeVisible();
  // The toast comes once the save has landed; a test that ends before that leaves the block where it was dragged.
  await expect(toastOf(page, 'ההזזה בוטלה')).toBeVisible();
});

test('a drag keeps its place under the pointer when the page scrolls', async ({ page }) => {
  // Shorter than the grid, so the page scrolls.
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, student);
  await openWeek(page);
  const home = doctor(page, '13:00–14:00', 'שבת');
  await home.hover();
  const box = (await home.boundingBox())!;
  const before = await page.evaluate(() => window.scrollY);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight - window.scrollY)).toBeGreaterThanOrEqual(5 * HOUR);

  // Five hours of the grid pass under a still pointer; then it moves a little, sideways only.
  await page.mouse.down();
  await page.mouse.wheel(0, 5 * HOUR);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before + 5 * HOUR);
  await page.mouse.move(box.x + box.width / 2 + 8, box.y + box.height / 2, { steps: 2 });
  await page.mouse.up();
  await expect(doctor(page, '18:00–19:00', 'שבת')).toBeVisible();
  await page.locator('[data-sonner-toast]').getByRole('button', { name: 'בטל' }).click();
  await expect(doctor(page, '13:00–14:00', 'שבת')).toBeVisible();
  await expect(toastOf(page, 'ההזזה בוטלה')).toBeVisible();
});

test('a press whose release the block never got does not go on dragging', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);
  const home = doctor(page, '13:00–14:00', 'שבת');
  const study = grid(page).getByRole('button', { name: new RegExp(`^${esc(seed.assignment)}.* מ־09:00 עד 10:30`) });
  await home.hover();
  const box = (await home.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;

  // The browser takes the pointer away in the middle of a drag (as a menu does): the drag is over.
  await page.mouse.down();
  await page.mouse.move(x, y - HOUR, { steps: 4 });
  await expect(home).toHaveClass(/opacity-40/);
  await home.evaluate((el) => el.releasePointerCapture(1));
  await page.mouse.move(x + 1, y - HOUR);
  await expect(home).not.toHaveClass(/opacity-40/);
  await page.mouse.up();

  // The same, and this time the page is not even told. Passing over the block with no button held is not a drag.
  await page.evaluate(() => document.addEventListener('lostpointercapture', (ev) => ev.stopImmediatePropagation(), true));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - HOUR, { steps: 4 });
  await home.evaluate((el) => el.releasePointerCapture(1));
  // Released at the page's corner, far from any block.
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.move(x, y + 20, { steps: 4 });
  await expect(home).not.toHaveClass(/opacity-40/);

  // And a release that lands on another block moves nothing.
  await page.mouse.move(x, y);
  await page.mouse.down();
  const other = (await study.boundingBox())!;
  await page.mouse.move(other.x + other.width / 2, other.y + other.height / 2, { steps: 6 });
  await home.evaluate((el) => el.releasePointerCapture(1));
  await page.mouse.up();
  await expect(home).not.toHaveClass(/opacity-40/);
  await expect(home).toBeVisible();
  await expect(toastOf(page, /הועבר|לא הצלחנו/)).toHaveCount(0);
});

test('a block picked up again before its move was saved still moves', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);
  const [, , , , , fri, sat] = seed.days;

  // The first save waits at the door.
  let land!: () => void;
  const landed = new Promise<void>((r) => (land = r));
  await page.route('**/calendar**', async (route) => {
    if (route.request().method() === 'POST') await landed;
    await route.continue();
  });
  await drag(page, doctor(page, '13:00–14:00', 'שבת'), { day: fri });
  const moved = doctor(page, '13:00–14:00', 'שישי');
  await expect(moved).toBeVisible();

  // The block is picked up again, and the save lands while it is in the air.
  await moved.hover();
  const box = (await moved.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.down();
  await page.mouse.move(x, y - HOUR, { steps: 4 });
  land();
  await expect(toastOf(page, 'הועבר ליום שישי 13:00')).toBeVisible();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(moved).toHaveClass(/opacity-40/);

  // The drag goes on to where it is released.
  await page.mouse.move(x, y - 2 * HOUR, { steps: 4 });
  await page.mouse.up();
  await expect(doctor(page, '11:00–12:00', 'שישי')).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום שישי 11:00')).toBeVisible();

  // Right after a save it can be dragged again: back home.
  await drag(page, doctor(page, '11:00–12:00', 'שישי'), { day: sat, dy: 2 * HOUR });
  await expect(doctor(page, '13:00–14:00', 'שבת')).toBeVisible();
  await expect(toastOf(page, 'הועבר ליום שבת 13:00')).toBeVisible();
});

test('the week plan shows on the home page with its total', async ({ page }) => {
  await signIn(page, student);
  await expect(page.getByRole('region', { name: 'על מה אני עובד בשבוע הקרוב' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'לתכנון השבוע' }).first()).toHaveAttribute('href', '/calendar');
  await expect(page.getByRole('region', { name: 'על מה אני עובד בשבוע הקרוב' }).getByRole('link', { name: 'לתכנון השבוע' })).toHaveAttribute('href', /^\/calendar\?week=\d{4}-\d{2}-\d{2}$/);
});

test('the week shows each course in its own color, with a legend, and a due label with its hour', async ({ page }) => {
  await signIn(page, student);
  await openWeek(page);
  await expect(page.getByRole('list', { name: 'צבעי הקורסים' }).getByText(seed.courseName, { exact: true })).toBeVisible();
  // In the "דדליינים" strip at the top of its day, not at the bottom of the hour grid.
  const due = grid(page).locator(`[data-day="${seed.days[4]}"]`).getByRole('list', { name: /^דדליינים/ }).getByRole('listitem', { name: new RegExp(`^${seed.assignment}, הגשה`) });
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

test('a class from the Yedion is dragged: that meeting alone moves and is marked; back home the mark goes; removed, it returns to its own hours', async ({ page }) => {
  // The series of the test above: a lecture every Tuesday 10:00–12:00.
  await page.setViewportSize({ width: 1280, height: 1400 });
  await signIn(page, student);
  await openWeek(page);
  const [, , tue] = seed.days;
  const lecture = (range: string, day: string) => grid(page).getByRole('button', { name: new RegExp(`^${esc(seed.courseName)} ${spoken(range)} ?, שיעור, ${day}`) });
  const undo = () => page.locator('[data-sonner-toast]').getByRole('button', { name: 'בטל' }).click();

  // To Wednesday, two hours later.
  await drag(page, lecture('10:00–12:00', 'שלישי'), { day: seed.days[3], dy: 2 * HOUR });
  await expect(toastOf(page, 'הועבר ליום רביעי 12:00')).toBeVisible();
  await expect(lecture('12:00–14:00', 'רביעי')).toHaveAccessibleName(/ידיעון · הוזז/);
  await expect(lecture('10:00–12:00', 'שלישי')).toHaveCount(0);

  // The next week's meeting keeps the Yedion's hours.
  await page.goto(`/calendar?week=${addDays(seed.days[0], 7)}`);
  await expect(lecture('10:00–12:00', 'שלישי')).toBeVisible();
  await expect(lecture('10:00–12:00', 'שלישי')).not.toHaveAccessibleName(/הוזז/);

  // It was saved. Moved once more, and "בטל" puts it back where it was dragged from.
  await openWeek(page);
  await drag(page, lecture('12:00–14:00', 'רביעי'), { day: seed.days[4] });
  await expect(lecture('12:00–14:00', 'חמישי')).toBeVisible();
  await undo();
  await expect(toastOf(page, 'ההזזה בוטלה')).toBeVisible();
  await expect(lecture('12:00–14:00', 'רביעי')).toHaveAccessibleName(/הוזז/);

  // Dragged back to its own hours, it is a meeting like the others again.
  await drag(page, lecture('12:00–14:00', 'רביעי'), { day: tue, dy: -2 * HOUR });
  await expect(toastOf(page, 'הועבר ליום שלישי 10:00')).toBeVisible();
  await expect(lecture('10:00–12:00', 'שלישי')).not.toHaveAccessibleName(/הוזז/);

  // A moved meeting is removed as the meeting it is in the Yedion, and "החזר" brings it back there.
  await drag(page, lecture('10:00–12:00', 'שלישי'), { day: seed.days[3] });
  await expect(lecture('10:00–12:00', 'רביעי')).toHaveAccessibleName(/הוזז/);
  await lecture('10:00–12:00', 'רביעי').click();
  const dialog = page.getByRole('dialog', { name: seed.courseName });
  await expect(dialog).toContainText(`יום רביעי ${shortDate(seed.days[3])}`);
  await dialog.getByRole('button', { name: 'הסר את המפגש הזה' }).click();
  await expect(dialog).toBeHidden();
  await expect(grid(page).getByRole('button', { name: /ידיעון/ })).toHaveCount(0);
  await page.getByText(/^הוסרו מהיומן/).click();
  const removed = page.getByRole('list', { name: 'שיעורים שהוסרו מהיומן' });
  await expect(removed).toContainText(`המפגש של ${shortDate(tue)}`);
  await removed.getByRole('button', { name: /^החזר/ }).click();
  await expect(lecture('10:00–12:00', 'שלישי')).not.toHaveAccessibleName(/הוזז/);
});

test('today: an exam with no length shows its title and hour whole, and the column is marked with the hour line', async ({ page }) => {
  const today = jerusalemDay(new Date());
  await seedExam(student.id, 0, 'בניין 5');
  // Midday in Israel, so the line is inside the grid whenever the test runs.
  await page.clock.setFixedTime(new Date(`${today}T10:00:00Z`));
  await signIn(page, student);
  await page.goto('/calendar');
  const column = grid(page).locator(`[data-col="${today}"]`);
  await expect(grid(page).locator(`[data-day="${today}"]`)).toContainText('היום');
  await expect(column.locator('[data-now]')).toHaveCount(1);
  const exam = column.getByRole('listitem').filter({ hasText: ', מבחן,' }).locator('div');
  await expect(exam.getByText('09:00', { exact: true })).toBeVisible();
  await expect(exam).not.toContainText('09:00–09:00');
  // The text is not cut: the box holds a whole line.
  expect(await exam.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary}`).join(' | ')}`)).toEqual([]);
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
