import type { Page } from '@playwright/test';

/**
 * Every CSS animation and transition has finished, so axe sees settled colors. Two frames first:
 * an entry animation that has not started yet is not in getAnimations().
 */
export async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
}
