import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The database is in eu-central-1 (Frankfurt, as the privacy page says). A function in another
// region pays an ocean crossing on every database round trip, and a page makes many of them.
describe('deployment config: function region', () => {
  it('functions run in Frankfurt (fra1), next to the database', () => {
    const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as { regions?: string[] };
    expect(config.regions).toEqual(['fra1']);
  });
});
