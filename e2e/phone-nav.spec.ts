import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { seedHomeItems, type SeededHomeItems } from '../tests/integration/helpers/home-items';
import { seedMoodleSource } from '../tests/integration/helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from '../tests/integration/helpers/users';
import { settle } from './settle';
import { signIn } from './sign-in';

// Own student, with items on the home page: one test checks an item off.
let student: TestUser;
let items: SeededHomeItems;

test.beforeAll(async () => {
  student = await createTestUser('e2e-phone-nav');
  await seedMoodleSource(student.id);
  items = await seedHomeItems(student.id);
});

test.afterAll(async () => {
  if (student) await deleteTestUser(student.id);
});

/** The visible main navigation: the bottom bar on a phone, the side panel from 768px. */
const nav = (page: Page) => page.getByRole('navigation', { name: 'ראשי' });
const more = (page: Page) => nav(page).getByRole('button', { name: 'עוד' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'עוד' });
/** The top edge of the bar, in viewport pixels. */
const barTop = async (page: Page) => (await nav(page).boundingBox())!.y;

test.describe('on a phone (375px)', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('a bar at the bottom holds four pages and "עוד", in order, and stays there while the page scrolls', async ({ page }) => {
    await signIn(page, student);
    await expect(nav(page)).toHaveCount(1);
    await expect(nav(page).locator('a, button')).toHaveText(['בית', 'לוח שבועי', 'מטלות', 'קורסים', 'עוד']);
    await expect(page.getByRole('button', { name: 'תפריט' })).toHaveCount(0);
    // The logo, in the top bar, leads home.
    await expect(page.getByRole('banner').getByRole('link', { name: 'הסמסטר שלי' })).toHaveAttribute('href', '/');

    const before = await nav(page).boundingBox();
    expect(before!.y + before!.height).toBeCloseTo(812, 0);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    expect((await nav(page).boundingBox())!.y).toBeCloseTo(before!.y, 0);
    // Every target is at least 44px.
    for (const box of await nav(page).locator('a, button').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });

  test('the bar marks the current section: the page, a page under it, and "עוד" for a page inside it', async ({ page }) => {
    await signIn(page, student);
    await expect(nav(page).getByRole('link', { name: 'בית' })).toHaveAttribute('aria-current', 'page');
    await expect(nav(page).locator('[aria-current]')).toHaveCount(1);

    await page.goto('/courses');
    await page.getByRole('main').locator('a[href^="/courses/"]:visible').first().click();
    await expect(page).toHaveURL(/\/courses\/[0-9a-f-]{36}/);
    await expect(nav(page).getByRole('link', { name: 'קורסים' })).toHaveAttribute('aria-current', 'page');
    await expect(nav(page).locator('[aria-current]')).toHaveCount(1);

    await page.goto('/exams');
    await expect(more(page)).toHaveAttribute('aria-current', 'true');
    await expect(nav(page).locator('[aria-current]')).toHaveCount(1);
    await more(page).click();
    await expect(sheet(page).getByRole('link', { name: 'מבחנים' })).toHaveAttribute('aria-current', 'page');
  });

  test('"עוד" opens and closes from the keyboard, and focus returns to it', async ({ page }) => {
    await signIn(page, student);
    await expect(more(page)).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
    // Closed, its content is not in the document: the email appears once.
    await expect(page.locator('bdi', { hasText: student.email }).filter({ visible: true })).toHaveCount(0);

    await more(page).focus();
    await page.keyboard.press('Enter');
    await expect(sheet(page)).toBeVisible();
    await expect(more(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(sheet(page).getByRole('link')).toHaveText(['מבחנים', 'פעילות אחרונה', 'הגדרות']);
    await expect(sheet(page).locator('bdi', { hasText: student.email })).toBeVisible();
    await expect(sheet(page).getByRole('button', { name: 'יציאה' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sheet(page)).toBeHidden();
    await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(more(page)).toBeFocused();
  });

  test('"עוד" closes when the screen widens to the side panel', async ({ page }) => {
    await signIn(page, student);
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 812 });
    await expect(sheet(page)).toBeHidden();
    await expect(page.locator('bdi', { hasText: student.email })).toHaveCount(1);
  });

  test('a student signs out from inside "עוד"', async ({ page }) => {
    await signIn(page, student);
    await more(page).click();
    await sheet(page).getByRole('button', { name: 'יציאה' }).click();
    await expect(page).toHaveURL(/\/login\?signed_out=1$/);
  });

  test('the end of the page shows above the bar', async ({ page }) => {
    await signIn(page, student);
    for (const path of ['/', '/assignments', '/settings/sources']) {
      await page.goto(path);
      await settle(page);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const mainBottom = await page.getByRole('main').evaluate((el) => el.getBoundingClientRect().bottom);
      expect(mainBottom, path).toBeLessThanOrEqual(await barTop(page));
    }
  });

  test('"בטל" in a toast is above the bar and can be pressed', async ({ page }) => {
    await signIn(page, student);
    const box = page.getByRole('checkbox', { name: `סימון השלמה: ${items.tagged}` });
    await box.click();
    const undo = page.locator('[data-sonner-toast]').filter({ hasText: 'סומנה כהושלמה' }).getByRole('button', { name: 'בטל' });
    await expect(undo).toBeVisible();
    await settle(page);
    const b = (await undo.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(await barTop(page));
    await undo.click();
    await expect(box).toHaveAttribute('aria-checked', 'false');
  });

  test('an open dialog covers the bar', async ({ page }) => {
    await signIn(page, student);
    const bar = (await nav(page).boundingBox())!;
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    await settle(page);
    // Whatever is at the middle of the bar now belongs to the dialog (its sheet or its scrim).
    const inDialog = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('dialog') !== null, [bar.x + bar.width / 2, bar.y + bar.height / 2]);
    expect(inDialog).toBe(true);
  });

  for (const theme of ['mint', 'black', 'pink'] as const) {
    test(`no axe violations on the ${theme} canvas, with "עוד" closed and open`, async ({ page, context, baseURL }) => {
      if (theme !== 'mint') await context.addCookies([{ name: 'canvas', value: theme, url: baseURL! }]);
      await signIn(page, student);
      await settle(page);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await more(page).click();
      await expect(sheet(page)).toBeVisible();
      await settle(page);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    });
  }
});

test.describe('on the narrowest phone (320px)', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('nothing scrolls sideways, and the date stays on one line', async ({ page }) => {
    await signIn(page, student);
    await settle(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await expect(nav(page).locator('a, button')).toHaveCount(5);
    const time = page.getByRole('banner').locator('time');
    expect((await time.boundingBox())!.height).toBeLessThan(30);
  });
});

test.describe('on a desktop (1280px)', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('there is no bar: the side panel lists every page, with the account under them', async ({ page }) => {
    await signIn(page, student);
    await expect(nav(page)).toHaveCount(1);
    await expect(nav(page).getByRole('link')).toHaveText(['בית', 'לוח שבועי', 'קורסים', 'מטלות', 'מבחנים', 'פעילות אחרונה', 'הגדרות']);
    await expect(page.getByRole('button', { name: 'עוד', exact: true })).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: 'סרגל צד' }).locator('bdi', { hasText: student.email })).toBeVisible();
    await expect(page.getByRole('banner').getByRole('link', { name: 'הסמסטר שלי' })).toHaveCount(0);
  });
});
