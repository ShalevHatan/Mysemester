import { expect, type Page } from '@playwright/test';

/**
 * Signs in through the password form and waits for the home page. `home: false` skips the wait,
 * for a student who lands somewhere else (the first sign-in guide).
 */
export async function signIn(page: Page, user: { email: string; password: string }, { home = true } = {}) {
  await page.goto('/login/password');
  await page.getByLabel('מייל').fill(user.email);
  await page.getByLabel('סיסמה').fill(user.password);
  await page.getByRole('button', { name: 'כניסה', exact: true }).click();
  if (home) await expect(page).toHaveURL('/');
}
