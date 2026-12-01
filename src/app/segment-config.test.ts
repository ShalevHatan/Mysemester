import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// A sync of 20 sources can take minutes; the platform default would cut it off.
describe('route segment config: maxDuration', () => {
  it('the cron route allows 300 seconds', async () => {
    const route = await import('@/app/api/cron/sync/route');
    expect(route.maxDuration).toBe(300);
  });

  it('the sources page (whose Server Actions sync) allows 300 seconds', () => {
    // Read as text: importing the page would pull in request-time Next modules.
    const page = readFileSync('src/app/(app)/settings/sources/page.tsx', 'utf8');
    expect(page).toMatch(/^export const maxDuration = 300;$/m);
  });
});
