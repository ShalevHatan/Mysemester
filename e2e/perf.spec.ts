import { expect, test } from '@playwright/test';
import { seedThreeSemesters } from '../tests/integration/helpers/semesters';
import { createTestUser, deleteTestUser } from '../tests/integration/helpers/users';

// Run on demand against the production build: PERF=1 CI=true npx playwright test e2e/perf.spec.ts
// (CI=true makes the config serve `next start` from .next-test; build it first with npm run build:test).
test.skip(!process.env.PERF, 'performance measurement runs on demand (PERF=1)');

test('home page load on a throttled mobile connection, three semesters of data', async ({ page, context }) => {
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
    // Lighthouse's mobile preset: 150 ms RTT, 1.6 Mbps down, 750 Kbps up, 4x CPU slowdown.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    // Every run is a cold load: JS, CSS and fonts come over the throttled link each time.
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

    const runs: { ttfb: number; fcp: number; lcp: number; load: number }[] = [];
    for (let i = 0; i < 3; i++) {
      await page.goto('/', { waitUntil: 'load' });
      await page.getByRole('region', { name: 'מה על הפרק' }).waitFor();
      runs.push(
        await page.evaluate(
          () =>
            new Promise<{ ttfb: number; fcp: number; lcp: number; load: number }>((resolve) => {
              const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
              const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
              new PerformanceObserver((list) => {
                const entries = list.getEntries();
                resolve({ ttfb: nav.responseStart, fcp, lcp: entries[entries.length - 1].startTime, load: nav.loadEventEnd });
              }).observe({ type: 'largest-contentful-paint', buffered: true });
            }),
        ),
      );
    }
    const median = (k: keyof (typeof runs)[number]) => [...runs.map((r) => r[k])].sort((a, b) => a - b)[1];
    console.log(`PERF home (390px, slow 4G, 4x CPU, median of 3, cold cache): TTFB ${Math.round(median('ttfb'))} ms, FCP ${Math.round(median('fcp'))} ms, LCP ${Math.round(median('lcp'))} ms, load ${Math.round(median('load'))} ms`);
    expect(median('lcp')).toBeLessThan(4000);
  } finally {
    await deleteTestUser(user.id);
  }
});
