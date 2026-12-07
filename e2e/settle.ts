import { expect, type Page } from '@playwright/test';

/**
 * The screen has arrived and stands still, so axe sees settled colors.
 *
 * First the data: every page streams it in place of a visible "טוען…" line (its <Suspense>
 * fallback), and what streams in enters with a fade. While that line still shows, nothing is
 * animating yet, so the animations alone would look finished and the fade would start under axe.
 * Earlier screens stay in the document, hidden, so only a visible line counts.
 *
 * Then the title. Next streams it apart from the content, and after a Server Action it takes the
 * old <title> out and puts a new one in when its own piece of the response arrives. If that piece
 * comes after the content, the refreshed page stands for a moment with no title at all. A title
 * that never comes back still fails, here.
 *
 * Then every CSS animation and transition has finished. Two frames first: an entry animation
 * that has not started yet is not in getAnimations().
 */
export async function settle(page: Page) {
  await expect(page.getByRole('status').filter({ hasText: 'טוען…', visible: true })).toHaveCount(0);
  await expect(page).toHaveTitle(/\S/);
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
}
