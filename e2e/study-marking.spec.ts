import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addDays, slotText } from '../src/domain/calendar';
import { makeups, seedStudyToday, setOutcome } from '../tests/integration/helpers/calendar';
import { seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';
import { pickDate } from './date-field';
import { settle } from './settle';
import { signIn } from './sign-in';

// Marking study time that has started: "למדתי" / "לא הספקתי", and making up what was missed (ADR-0020).
// One student and one plan for the whole file, planted again before each test.
test.describe.configure({ mode: 'serial' });

let student: TestUser;
let seed: Awaited<ReturnType<typeof seedStudyToday>>;

test.beforeAll(async () => {
  student = await createTestUser('e2e-marking');
  await seedMoodleSource(student.id);
});
test.afterAll(async () => {
  if (student) await deleteTestUser(student.id);
});
test.beforeEach(async ({ page }) => {
  seed = await seedStudyToday(student.id);
  // Midday in Israel for the browser, whenever the test runs: "סימון ג" (23:30) has not started.
  await page.clock.setFixedTime(new Date(`${seed.today}T10:00:00Z`));
});

const card = (page: Page) => page.getByRole('region', { name: 'על מה אני עובד בשבוע הקרוב' });
/** A button of one study time's marking, by its visible word and the study time's topic. */
const mark = (page: Page, word: string, topic: string) => page.getByRole('button', { name: new RegExp(`^${word} ?: .*${topic}$`) });
const undo = (page: Page, topic: string) => page.getByRole('button', { name: new RegExp(`^בטל ?: .*${topic}$`) });
const asking = (page: Page) => page.getByRole('group', { name: /^מתי להשלים\?/ });
async function noViolations(page: Page) {
  await settle(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} ${n.failureSummary}`).join(' | ')}`)).toEqual([]);
}
async function openHome(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await signIn(page, student);
  await expect(mark(page, 'למדתי', 'סימון א')).toBeVisible();
}

for (const width of [375, 1280]) {
  test.describe(`at ${width}px`, () => {
    test('"למדתי" and "בטל" on the home card, from the keyboard', async ({ page }) => {
      await openHome(page, width);
      // What has not started has no buttons, and says so.
      await expect(mark(page, 'למדתי', 'סימון ג')).toHaveCount(0);
      await expect(card(page).getByText('עוד לא התחיל')).toHaveCount(1);
      await expect(card(page).getByText(/^סה״כ 1\.8 ש׳/)).toBeVisible();
      // The buttons stand beside the row's own button, 44px high.
      const box = await mark(page, 'למדתי', 'סימון א').boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
      await noViolations(page);

      await mark(page, 'למדתי', 'סימון א').focus();
      await page.keyboard.press('Enter');
      await expect(undo(page, 'סימון א')).toBeFocused();
      await expect(card(page).getByRole('status').filter({ hasText: 'סומן: למדתי' })).toHaveCount(1);
      await expect(card(page).getByText('נלמדו 1 מתוך 1.8 ש׳')).toBeVisible();
      await noViolations(page);

      await page.reload();
      await expect(undo(page, 'סימון א')).toBeVisible();
      await expect(mark(page, 'למדתי', 'סימון א')).toHaveCount(0);

      await undo(page, 'סימון א').focus();
      await page.keyboard.press('Enter');
      await expect(mark(page, 'למדתי', 'סימון א')).toBeFocused();
      await expect(card(page).getByText(/^סה״כ 1\.8 ש׳/)).toBeVisible();
    });

    test('"לא הספקתי": a suggested time, a refresh, and "בטל" removes the make-up', async ({ page }) => {
      await openHome(page, width);
      await mark(page, 'לא הספקתי', 'סימון א').focus();
      await page.keyboard.press('Enter');
      // Tomorrow 09:00-10:00 is taken: 08:00-09:00 touches it, and touching is allowed.
      const first = slotText(seed.tomorrow, '08:00');
      await expect(asking(page).getByRole('button')).toHaveText([first, slotText(addDays(seed.tomorrow, 1), '08:00'), slotText(addDays(seed.tomorrow, 2), '08:00'), 'לבחור זמן אחר', 'בלי להשלים', 'ביטול']);
      await noViolations(page);
      // Nothing is saved yet, and "ביטול" goes back to the two buttons.
      expect(await makeups(student.id)).toEqual([]);
      await asking(page).getByRole('button', { name: 'ביטול' }).click();
      await expect(mark(page, 'למדתי', 'סימון א')).toBeFocused();

      await mark(page, 'לא הספקתי', 'סימון א').click();
      await asking(page).getByRole('button', { name: first }).click();
      await expect(card(page).getByText(`לא הספקתי · הועבר ל${first}`)).toBeVisible();
      await expect(undo(page, 'סימון א')).toBeFocused();
      expect(await makeups(student.id)).toMatchObject([{ day: seed.tomorrow, start_time: '08:00:00' }]);
      // Missed time is out of the day's total; the header counts what was learned out of all that is shown.
      await expect(card(page).getByText('נלמדו 0 מתוך 1.8 ש׳')).toBeVisible();
      await noViolations(page);

      await page.reload();
      await expect(card(page).getByText(`לא הספקתי · הועבר ל${first}`)).toBeVisible();
      await undo(page, 'סימון א').click();
      await expect(mark(page, 'למדתי', 'סימון א')).toBeFocused();
      expect(await makeups(student.id)).toEqual([]);

      // "בלי להשלים": the mark alone.
      await mark(page, 'לא הספקתי', 'סימון ב').click();
      await asking(page).getByRole('button', { name: 'בלי להשלים' }).click();
      await expect(undo(page, 'סימון ב')).toBeFocused();
      await expect(card(page).getByText('לא הספקתי', { exact: true })).toBeVisible();
      expect(await makeups(student.id)).toEqual([]);
    });

    test('"לבחור זמן אחר": a time that overlaps is shown, and saved only with "שמור בכל זאת"', async ({ page }) => {
      await openHome(page, width);
      await mark(page, 'לא הספקתי', 'סימון א').click();
      await asking(page).getByRole('button', { name: 'לבחור זמן אחר' }).click();
      const dialog = page.getByRole('dialog', { name: 'מתי להשלים?' });
      // Day and hour only.
      await expect(dialog.getByLabel('שעות', { exact: true })).toHaveCount(0);
      await expect(dialog.getByLabel(/^נושא/)).toHaveCount(0);
      await pickDate(dialog, 'יום', seed.tomorrow);
      await dialog.getByLabel('שעת התחלה (לא חובה)').selectOption('09:30');
      await dialog.getByRole('button', { name: 'שמור', exact: true }).click();
      await expect(dialog.getByRole('alert')).toContainText('תפוס מחר');
      await noViolations(page);
      expect(await makeups(student.id)).toEqual([]);
      await dialog.getByRole('button', { name: 'שמור בכל זאת' }).click();
      await expect(dialog).toBeHidden();
      await expect(card(page).getByText(`לא הספקתי · הועבר ל${slotText(seed.tomorrow, '09:30')}`)).toBeVisible();
      expect(await makeups(student.id)).toMatchObject([{ day: seed.tomorrow, start_time: '09:30:00' }]);
    });

    test('the calendar: marking in the study time dialog, the mark on the event, and what a marked one allows', async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, student);
      await page.goto('/calendar');
      const event = (topic: string) => page.getByRole('button', { name: new RegExp(topic) }).filter({ visible: true }).first();
      const dialog = page.getByRole('dialog', { name: 'זמן למידה' });
      const toastUndo = page.getByRole('region', { name: /התראות/ }).getByRole('button', { name: 'בטל', exact: true });

      // Not started: the form as it always was, with nothing to mark.
      await event('סימון ג').click();
      await expect(dialog.getByRole('button', { name: 'שמור', exact: true })).toBeVisible();
      await expect(dialog.getByText('לא סומן')).toHaveCount(0);
      await page.keyboard.press('Escape');

      // Started and not marked: "לא סומן", and the two buttons.
      await event('סימון א').click();
      await expect(dialog.getByText('לא סומן')).toBeVisible();
      await noViolations(page);
      await dialog.getByRole('button', { name: /^למדתי/ }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('סומן: למדתי')).toBeVisible();
      await expect(event('סימון א')).toHaveAccessibleName(/למדתי/);
      await noViolations(page);

      // Marked: its state, "ביטול הסימון" and "הסר". No form, and it is not dragged.
      if (width >= 1024) await expect(event('סימון א')).not.toHaveClass(/cursor-grab/);
      await event('סימון א').click();
      await expect(dialog.getByText('למדתי', { exact: true })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'שמור', exact: true })).toHaveCount(0);
      await expect(dialog.getByRole('button', { name: 'הסר' })).toBeVisible();
      await noViolations(page);
      await dialog.getByRole('button', { name: /^ביטול הסימון/ }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('הסימון בוטל')).toBeVisible();
      await expect(event('סימון א')).not.toHaveAccessibleName(/למדתי/);

      // "לא הספקתי" with a suggested time, then "בטל" in the message takes both back.
      await event('סימון א').click();
      await dialog.getByRole('button', { name: /^לא הספקתי/ }).click();
      await asking(page).getByRole('button', { name: slotText(seed.tomorrow, '08:00') }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText('סומן: לא הספקתי')).toBeVisible();
      await expect(event('סימון א')).toHaveAccessibleName(/לא הספקתי/);
      expect(await makeups(student.id)).toHaveLength(1);
      await toastUndo.click();
      await expect(event('סימון א')).not.toHaveAccessibleName(/לא הספקתי/);
      expect(await makeups(student.id)).toEqual([]);
    });

    test('a make-up that is itself marked keeps the mark of its original', async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await signIn(page, student);
      await mark(page, 'לא הספקתי', 'סימון א').click();
      await asking(page).getByRole('button', { name: slotText(seed.tomorrow, '08:00') }).click();
      await expect(undo(page, 'סימון א')).toBeVisible();
      const [copy] = await makeups(student.id);
      await setOutcome(copy.id, 'done');

      await undo(page, 'סימון א').click();
      await expect(card(page).getByRole('alert')).toHaveText('ההשלמה כבר סומנה. בטל קודם את הסימון שלה.');
      expect(await makeups(student.id)).toHaveLength(1);

      // The calendar's dialog says what "ביטול הסימון" would remove, and is refused the same way.
      await page.goto('/calendar');
      await page.getByRole('button', { name: /סימון א/ }).filter({ visible: true }).first().click();
      const dialog = page.getByRole('dialog', { name: 'זמן למידה' });
      const [, m, d] = seed.tomorrow.split('-').map(Number);
      await expect(dialog.getByText(`ההשלמה ב-${d}.${m} תוסר`)).toBeVisible();
      await dialog.getByRole('button', { name: /^ביטול הסימון/ }).click();
      await expect(dialog.getByRole('alert')).toHaveText('ההשלמה כבר סומנה. בטל קודם את הסימון שלה.');
      // Removing the original leaves the make-up.
      await dialog.getByRole('button', { name: 'הסר' }).click();
      await expect(dialog).toBeHidden();
      await expect.poll(() => makeups(student.id)).toEqual([]);
    });
  });
}

test('the buttons appear when the hour comes, with no refresh', async ({ page }) => {
  await openHome(page, 1280);
  await expect(mark(page, 'למדתי', 'סימון ג')).toHaveCount(0);
  // 23:45 in Israel in winter, after midnight in summer: past 23:30 either way.
  await page.clock.setFixedTime(new Date(`${seed.today}T21:45:00Z`));
  await expect(mark(page, 'למדתי', 'סימון ג')).toBeVisible({ timeout: 25_000 });
  await expect(card(page).getByText('עוד לא התחיל')).toHaveCount(0);
});

test('with no network the mark is not saved: the buttons stay, with the reason', async ({ page, context }) => {
  await openHome(page, 1280);
  await context.setOffline(true);
  await mark(page, 'למדתי', 'סימון א').click();
  await expect(card(page).getByRole('alert')).toHaveText('לא הצלחנו לשמור. נסה שוב.');
  await expect(mark(page, 'למדתי', 'סימון א')).toBeEnabled();
  await context.setOffline(false);
  await mark(page, 'למדתי', 'סימון א').click();
  await expect(undo(page, 'סימון א')).toBeFocused();
});

test('the month view says the mark in the event\'s name', async ({ page }) => {
  await setOutcome(seed.original, 'done');
  await signIn(page, student);
  await page.goto('/calendar?view=month');
  await expect(page.getByRole('listitem').filter({ hasText: 'סימון א' }).first()).toHaveAccessibleName(/למדתי/);
  await noViolations(page);
});
