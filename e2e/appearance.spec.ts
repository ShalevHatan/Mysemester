import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readUsers } from './credentials';
import { settle } from './settle';
import { signIn } from './sign-in';

const { a: user } = readUsers();

/** The canvas theme the document carries (`data-canvas` on <html>), or null. */
const canvas = (page: Page) => page.evaluate(() => document.documentElement.dataset.canvas ?? null);

test('a student picks a canvas color in the settings, and it stays after a reload and on the sign-in page', async ({ page }) => {
  await signIn(page, user);
  await page.goto('/settings/appearance');
  const group = page.getByRole('radiogroup', { name: 'צבע הרקע' });
  await expect(group.getByRole('radio')).toHaveCount(3);
  await expect(group.getByRole('radio', { name: 'ירקרק' })).toBeChecked();
  expect(await canvas(page)).toBeNull();

  await group.getByRole('radio', { name: 'שחור' }).click();
  await expect(group.getByRole('radio', { name: 'שחור' })).toBeChecked();
  await expect(group).not.toHaveAttribute('aria-busy', 'true');
  expect(await canvas(page)).toBe('black');

  // The cookie is http-only and is read on the server: the reloaded document already carries it.
  await page.reload();
  expect(await canvas(page)).toBe('black');
  await expect(page.getByRole('radio', { name: 'שחור' })).toBeChecked();
  expect(await page.evaluate(() => document.cookie)).not.toContain('canvas=');

  await page.goto('/');
  expect(await canvas(page)).toBe('black');

  // The arrows move the choice (RTL: left is forward): black wraps around to mint.
  await page.goto('/settings/appearance');
  await page.getByRole('radio', { name: 'שחור' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('radio', { name: 'ירקרק' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'ירקרק' })).toBeFocused();
  await expect(page.getByRole('radiogroup')).not.toHaveAttribute('aria-busy', 'true');
  expect(await canvas(page)).toBeNull();
  await page.reload();
  expect(await canvas(page)).toBeNull();
});

test('a cookie with an unknown color leaves the default canvas', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'canvas', value: 'blue"><i>', url: baseURL! }]);
  await page.goto('/login');
  expect(await canvas(page)).toBeNull();
});

// Every color pair of the other canvases passes axe: text on the canvas, on the glass and in the cards.
for (const theme of ['black', 'pink'] as const) {
  for (const width of [1280, 375]) {
    test.describe(`the ${theme} canvas at ${width}px`, () => {
      test.use({ viewport: { width, height: 900 } });

      test(`/login has no axe violations on the ${theme} canvas at ${width}px`, async ({ page, context, baseURL }) => {
        await context.addCookies([{ name: 'canvas', value: theme, url: baseURL! }]);
        await page.goto('/login');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await settle(page);
        expect(await canvas(page)).toBe(theme);
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      });

      for (const path of ['/', '/calendar', '/calendar?view=month', '/courses', '/assignments', '/exams', '/activity', '/settings/appearance', '/settings/sources']) {
        test(`${path} has no axe violations on the ${theme} canvas at ${width}px`, async ({ page, context, baseURL }) => {
          await context.addCookies([{ name: 'canvas', value: theme, url: baseURL! }]);
          await signIn(page, user);
          await page.goto(path);
          await expect(page).toHaveTitle(/הסמסטר שלי/);
          await expect(page.getByRole('status').filter({ hasText: 'טוען…' })).toHaveCount(0);
          // The navigation: the side panel, or the phone's bottom bar ("עוד" open is in e2e/phone-nav.spec.ts).
          await expect(page.getByRole('navigation', { name: 'ראשי' }).getByRole('link', { name: 'בית', exact: true })).toBeVisible();
          await settle(page);
          expect(await canvas(page)).toBe(theme);
          expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
        });
      }
    });
  }
}
