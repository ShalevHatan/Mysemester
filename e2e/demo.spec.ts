import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { settle } from './settle';

test('the demo opens a made-up semester without signing in, marked as a demo, with no sources', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'לנסות בלי להתחבר: חשבון הדגמה' }).click();
  await expect(page).toHaveURL('/demo');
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
  await expect(page.getByRole('region', { name: /^דוח מסכם/ })).toContainText('3 מתוך 8');
});
