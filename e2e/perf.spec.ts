import { expect, test, type Page } from '@playwright/test';
import { seedThreeSemesters } from '../tests/integration/helpers/semesters';
import { createTestUser, deleteTestUser } from '../tests/integration/helpers/users';

// Run on demand against the production build: PERF=1 CI=true npx playwright test e2e/perf.spec.ts
// (CI=true makes the config serve `next start` from .next-test; build it first with npm run build:test).
test.skip(!process.env.PERF, 'performance measurement runs on demand (PERF=1)');

/** The screens a student opens most, each with the locator that shows its data has arrived. */
const ROUTES: { path: string; ready: (page: Page) => Promise<void> }[] = [
  { path: '/', ready: (page) => page.getByRole('region', { name: 'מה על הפרק' }).waitFor() },
  ...['/calendar', '/courses', '/assignments'].map((path) => ({
    path,
    // Every page streams its data in place of a "טוען…" line (its <Suspense> fallback).
    ready: async (page: Page) => {
      await page.locator('main').waitFor();
      // Only what is visible: screens opened earlier stay in the document, hidden.
      await expect(page.getByText('טוען…').filter({ visible: true })).toHaveCount(0);
    },
  })),
];

type Timing = {
  /** First byte of the document. */
  ttfb: number;
  /** Last byte of the document: the page streams, so this is when the server finished its data. */
  htmlDone: number;
  fcp: number;
  lcp: number;
  load: number;
  /** Compressed bytes of every script the page fetched. */
  jsKb: number;
};

/** The page's timings and script weight, read in the browser from the Performance API. */
function measure(page: Page): Promise<Timing> {
  return page.evaluate(
    () =>
      new Promise<Timing>((resolve) => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
        const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
        const scripts = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => r.initiatorType === 'script');
        const jsKb = scripts.reduce((sum, r) => sum + r.transferSize, 0) / 1024;
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          resolve({ ttfb: nav.responseStart, htmlDone: nav.responseEnd, fcp, lcp: entries[entries.length - 1].startTime, load: nav.loadEventEnd, jsKb });
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      }),
  );
}

/** Three cold loads of one route; the median of each number. */
async function medianOfThree(page: Page, route: (typeof ROUTES)[number]): Promise<Timing> {
  const runs: Timing[] = [];
  for (let i = 0; i < 3; i++) {
    await page.goto(route.path, { waitUntil: 'load' });
    await route.ready(page);
    runs.push(await measure(page));
  }
  const median = (k: keyof Timing) => Math.round([...runs.map((r) => r[k])].sort((a, b) => a - b)[1]);
  return { ttfb: median('ttfb'), htmlDone: median('htmlDone'), fcp: median('fcp'), lcp: median('lcp'), load: median('load'), jsKb: median('jsKb') };
}

test('page loads on a throttled mobile connection, three semesters of data', async ({ page, context }) => {
  // Five routes, three throttled cold loads each, after seeding.
  test.setTimeout(300_000);
  const user = await createTestUser('perf');
  try {
    await seedThreeSemesters(user.id);
    await page.goto('/login/password');
    await page.getByLabel('מייל').fill(user.email);
    await page.getByLabel('סיסמה').fill(user.password);
    await page.getByRole('button', { name: 'כניסה', exact: true }).click();
    await expect(page).toHaveURL('/');

    await page.setViewportSize({ width: 390, height: 844 });
    const cdp = await context.newCDPSession(page);
    // Every run is a cold load: JS, CSS and fonts are fetched each time. The Network domain must
    // be enabled on this session first; without it the two settings below are accepted and then
    // ignored for everything but the document, and the "cold" loads read scripts from the cache.
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

    // First with no throttling: the document's own timing is then the server's work (auth and
    // database round trips), which is what the loaders can change.
    const server = new Map<string, Timing>();
    for (const route of ROUTES) server.set(route.path, await medianOfThree(page, route));

    // Then Lighthouse's mobile preset: 150 ms RTT, 1.6 Mbps down, 750 Kbps up, 4x CPU slowdown.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    for (const route of ROUTES) {
      const t = await medianOfThree(page, route);
      const s = server.get(route.path)!;
      console.log(
        `PERF ${route.path} (390px, median of 3, cold cache): ` +
          `server first byte ${s.ttfb} ms, server stream done ${s.htmlDone} ms, JS ${t.jsKb} KB | ` +
          `slow 4G + 4x CPU: TTFB ${t.ttfb} ms, FCP ${t.fcp} ms, LCP ${t.lcp} ms, load ${t.load} ms`,
      );
      // A load that fetched no script bytes was served from the cache: not the cold load this measures.
      expect(t.jsKb, `scripts fetched over the network on ${route.path}`).toBeGreaterThan(0);
      expect(t.lcp, `LCP of ${route.path}`).toBeLessThan(4000);
    }

    // Moving between screens from the menu, as a student does all day: still slow 4G and 4x CPU,
    // with the browser cache as it is after the first day of use (every screen's scripts are in
    // it), and the time runs from the click until the next screen has its data.
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
    for (const route of ROUTES) {
      await page.goto(route.path, { waitUntil: 'load' });
      await route.ready(page);
    }
    await page.goto('/', { waitUntil: 'load' });
    await ROUTES[0].ready(page);
    const nav = page.getByRole('navigation', { name: 'ראשי' });
    const MENU = [['יומן', '/calendar'], ['קורסים', '/courses'], ['מטלות', '/assignments'], ['השבוע שלי', '/']] as const;
    // Twice around: the first visit to each screen in this document, then a return to it.
    for (const round of ['first visit', 'return']) {
      for (const [label, path] of MENU) {
        const route = ROUTES.find((r) => r.path === path)!;
        // At 390px the menu is behind its toggle; opening it is not part of the measured time.
        if (!(await nav.isVisible())) await page.getByRole('button', { name: 'תפריט' }).click();
        const link = nav.getByRole('link', { name: label, exact: true });
        const started = Date.now();
        await link.click();
        // Checked on every frame, inside the page: Playwright's own retrying assertions wait
        // 100, 250, 500 ms between tries, which is as long as the thing being measured. It
        // survives a page load too, so it times a full reload and a change inside the document alike.
        await page.waitForFunction(
          (target) =>
            location.pathname === target &&
            document.querySelector('main') !== null &&
            ![...document.querySelectorAll('[role="status"]')].some((el) => el.textContent?.trim() === 'טוען…' && el.getClientRects().length > 0),
          path,
          { polling: 'raf' },
        );
        const elapsed = Date.now() - started;
        // And then the ordinary check, outside the measured time, that the screen really is there.
        await route.ready(page);
        console.log(`PERF menu -> ${path}, ${round} (slow 4G + 4x CPU): ${elapsed} ms`);
      }
    }
  } finally {
    await deleteTestUser(user.id);
  }
});
