import { beforeEach, describe, expect, it, vi } from 'vitest';

const insert = vi.fn();
const loadTokenKey = vi.fn();

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/server/auth/require-user', () => ({
  requireUser: async () => ({ sub: '00000000-0000-0000-0000-00000000000a' }),
}));
vi.mock('@/server/crypto/secret-box', () => ({ loadTokenKey, encryptSecret: vi.fn() }));
vi.mock('@/sync/run-source-sync', () => ({ runSourceSync: vi.fn() }));
vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({ data: null, error: null }),
        insert: (row: unknown) => {
          insert(row);
          return { select: () => ({ single: async () => ({ data: { id: 'new' }, error: null }) }) };
        },
      };
      return q;
    },
  }),
}));

const { connectMoodleSource } = await import('./actions');

const VALID =
  'https://moodle27.braude.ac.il/calendar/export_execute.php?userid=1&authtoken=abc123&preset_what=all&preset_time=recentupcoming';

describe('connectMoodleSource', () => {
  beforeEach(() => {
    insert.mockClear();
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  it('checks the token key before inserting a source, so a missing key leaves no orphan row', async () => {
    loadTokenKey.mockImplementation(() => {
      throw new Error('ICAL_TOKEN_KEY is not set');
    });
    const form = new FormData();
    form.set('url', VALID);
    expect(await connectMoodleSource({ error: null }, form)).toEqual({ error: 'save_failed' });
    expect(insert).not.toHaveBeenCalled();
  });
});
