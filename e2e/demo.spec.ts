import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { settle } from './settle';

test('the demo opens a made-up semester without signing in, marked as a demo, with no sources', async ({ page }) => {
  // The demo is reached by its own address (the README links to it), not from the login page.
  await page.goto('/demo');
  await settle(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByRole('button', { name: 'כניסה לחשבון הדגמה' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('note').filter({ hasText: 'חשבון הדגמה: הנתונים בדויים ויימחקו תוך 24 שעות.' })).toBeVisible();
  const tasks = page.getByRole('region', { name: 'מה על הפרק' });
  await expect(tasks.getByText('מטלה 2: תזמון תהליכים', { exact: true }).first()).toBeVisible();

  await page.goto('/settings/sources');
  await expect(page.getByText('בחשבון הדגמה אין חיבור למודל או לידיעון.')).toBeVisible();
  await expect(page.getByLabel('קישור לוח השנה מהמודל')).toHaveCount(0);

  await page.goto('/exams');
  await expect(page.getByRole('region', { name: /מבחנים קרובים/ })).toContainText('מערכות הפעלה');

  await page.goto('/reports');
  await expect(page.getByRole('region', { name: /^דוח מסכם/ })).toContainText('4 תרגולים שנעשו');
});

test('the demo button shows it is working while the account is made, without changing size', async ({ page }) => {
  await page.goto('/demo');
  const button = page.getByRole('button', { name: 'כניסה לחשבון הדגמה' });
  const before = await button.boundingBox();
  // Hold the form's request for a moment so the pending state can be seen.
  await page.route('**/demo', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await new Promise((r) => setTimeout(r, 800));
    await route.continue();
  });
  await button.click();
  await expect(button).toHaveAttribute('aria-busy', 'true');
  const during = await button.boundingBox();
  expect(Math.round(during!.width)).toBe(Math.round(before!.width));
  expect(Math.round(during!.height)).toBe(Math.round(before!.height));
  await expect(page).toHaveURL('/');
});
