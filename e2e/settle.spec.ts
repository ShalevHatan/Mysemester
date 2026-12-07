import { expect, test } from '@playwright/test';
import { settle } from './settle';

// After a Server Action, Next takes the old <title> out, shows the new content, and puts the
// title back when its own piece of the response arrives. An axe run in between reports
// "document-title" (seen once in CI, in yedion.spec.ts).
test('settle waits for a title that arrives after the content', async ({ page }) => {
  await page.setContent('<html lang="he"><head></head><body><h1>מקורות</h1></body></html>');
  await page.evaluate(() => {
    setTimeout(() => {
      document.title = 'מקורות';
    }, 300);
  });
  await settle(page);
  expect(await page.title()).toBe('מקורות');
});
