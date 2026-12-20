import type { Locator } from '@playwright/test';

/**
 * Chooses `day` ("YYYY-MM-DD") in the date field named `label`, the way a student does: opens its
 * calendar, steps to the month, and presses the day.
 */
export async function pickDate(scope: Locator, label: string, day: string) {
  const [y, m, d] = day.split('-').map(Number);
  await scope.getByRole('combobox', { name: label, exact: true }).click();
  const panel = scope.page().getByRole('dialog', { name: 'בחירת תאריך' });
  const target = panel.getByRole('button', { name: new RegExp(` ${d}\\.${m}\\.${y}$`) });
  for (let step = 0; step < 36 && (await target.count()) === 0; step++) {
    // The day the calendar is on is named "ראשון 20.12.2026".
    const [, shownMonth, shownYear] = (await panel.locator('[tabindex="0"]').getAttribute('aria-label'))!.split(' ')[1].split('.').map(Number);
    const forward = y * 12 + m > shownYear * 12 + shownMonth;
    await panel.getByRole('button', { name: forward ? 'החודש הבא' : 'החודש הקודם' }).click();
  }
  await target.click();
}
