import { beforeEach, describe, expect, it, vi } from 'vitest';

const insert = vi.fn();
const rpc = vi.fn();
const loadTokenKey = vi.fn();
const runSourceSync = vi.fn();
// Active sources by kind, as the user's RLS-scoped lookup would return them.
let sourcesByKind: Record<string, { id: string }[]> = {};
// The signed-in session's claims; a test flips is_anonymous to act as a demo account.
let connectAllowed = true;
let claims: { sub: string; is_anonymous?: boolean } = { sub: '00000000-0000-0000-0000-00000000000a' };

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/server/auth/require-user', () => ({
  requireUser: async () => claims,
  requireLiveUser: async () => claims,
}));
vi.mock('@/server/crypto/secret-box', () => ({
  loadTokenKey,
  encryptSecret: () => ({ ciphertext: 'c', iv: 'i', authTag: 't', keyVersion: 1 }),
}));
vi.mock('@/sync/run-source-sync', () => ({ runSourceSync }));
vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    rpc: async (...args: unknown[]) => {
      rpc(...args);
      // note_source_connect answers whether this connect is within the per-user limit.
      return { data: args[0] === 'note_source_connect' ? connectAllowed : null, error: null };
    },
    from: () => {
      let kind = '';
      const q = {
        select: () => q,
        eq: (col: string, v: string) => {
          if (col === 'kind') kind = v;
          return q;
        },
        neq: () => q,
        order: async () => ({ data: sourcesByKind[kind] ?? [], error: null }),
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

const { connectSource, keepCourseSeparate, mergeCourse, refreshSources } = await import('./actions');

const VALID =
  'https://moodle27.braude.ac.il/calendar/export_execute.php?userid=1&authtoken=abc123&preset_what=all&preset_time=recentupcoming';
const YEDION =
  'https://info.braude.ac.il/yedion/fireflyweb.aspx?prgname=PublicHours&Google_InnerID=1&Google_Token=abc&Google_Population=S';
const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';

/** The connect form with a link in it. */
const form = (url: string) => {
  const f = new FormData();
  f.set('url', url);
  return f;
};

beforeEach(() => {
  insert.mockClear();
  rpc.mockClear();
  runSourceSync.mockReset();
  runSourceSync.mockResolvedValue({ outcome: 'success', counts: {} });
  loadTokenKey.mockReset();
  loadTokenKey.mockReturnValue(Buffer.alloc(32));
  sourcesByKind = {};
  claims = { sub: '00000000-0000-0000-0000-00000000000a' };
  connectAllowed = true;
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
});

describe('connectSource', () => {
  it('checks the token key before inserting a source, so a missing key leaves no orphan row', async () => {
    loadTokenKey.mockImplementation(() => {
      throw new Error('ICAL_TOKEN_KEY is not set');
    });
    expect(await connectSource('moodle', { error: null }, form(VALID))).toEqual({ error: 'save_failed' });
    expect(insert).not.toHaveBeenCalled();
  });

  it('validates by kind: a Moodle link is not a Yedion link', async () => {
    expect(await connectSource('yedion', { error: null }, form(VALID))).toEqual({ error: 'host_not_allowed' });
    expect(await connectSource('yedion', { error: null }, form(YEDION.replace('https:', 'http:')))).toEqual({
      error: 'not_https',
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it('a demo account never connects a source: nothing is stored or fetched', async () => {
    claims = { ...claims, is_anonymous: true };
    expect(await connectSource('moodle', { error: null }, form(VALID))).toEqual({ error: 'demo' });
    expect(insert).not.toHaveBeenCalled();
    expect(runSourceSync).not.toHaveBeenCalled();
  });

  it('past the per-user connect limit, nothing is stored or fetched', async () => {
    connectAllowed = false;
    expect(await connectSource('moodle', { error: null }, form(VALID))).toEqual({ error: 'too_many_connects' });
    expect(insert).not.toHaveBeenCalled();
    expect(runSourceSync).not.toHaveBeenCalled();
  });

  it('refuses an unknown kind', async () => {
    expect(await connectSource('canvas' as 'moodle', { error: null }, form(VALID))).toEqual({ error: 'invalid' });
    expect(insert).not.toHaveBeenCalled();
  });

  it('connecting the Yedion syncs the active Moodle sources first, whatever they return', async () => {
    sourcesByKind = { moodle: [{ id: 'm1' }] };
    runSourceSync.mockImplementation(async (id: string) =>
      id === 'm1' ? { outcome: 'skipped_locked', code: 'cooldown' } : { outcome: 'success', counts: {} },
    );
    expect(await connectSource('yedion', { error: null }, form(YEDION))).toEqual({ error: null });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ kind: 'yedion', url_host: 'info.braude.ac.il' }));
    expect(runSourceSync.mock.calls.map((c) => c[0])).toEqual(['m1', 'new']);
  });

  it('connecting Moodle syncs only that source', async () => {
    sourcesByKind = { moodle: [{ id: 'm1' }], yedion: [{ id: 'y1' }] };
    await connectSource('moodle', { error: null }, form(VALID));
    expect(runSourceSync.mock.calls.map((c) => c[0])).toEqual(['new']);
  });

  it('syncs a newly saved link without the user cooldown; the Moodle pre-sync keeps it', async () => {
    sourcesByKind = { moodle: [{ id: 'm1' }] };
    await connectSource('yedion', { error: null }, form(YEDION));
    expect(runSourceSync.mock.calls).toEqual([['m1', { minInterval: '2 minutes' }], ['new']]);
  });
});

describe('refreshSources', () => {
  it('runs Moodle sources before Yedion sources and tags each result with its kind', async () => {
    sourcesByKind = { yedion: [{ id: 'y1' }], moodle: [{ id: 'm1' }] };
    const { results } = await refreshSources();
    expect(runSourceSync.mock.calls.map((c) => c[0])).toEqual(['m1', 'y1']);
    expect(results).toEqual([
      { sourceId: 'm1', outcome: 'success', code: undefined, kind: 'moodle' },
      { sourceId: 'y1', outcome: 'success', code: undefined, kind: 'yedion' },
    ]);
  });
});

describe('refreshSources for a demo account', () => {
  it('syncs nothing and answers with no results', async () => {
    claims = { ...claims, is_anonymous: true };
    sourcesByKind = { moodle: [{ id: 'm1' }] };
    expect(await refreshSources()).toEqual({ results: [] });
    expect(runSourceSync).not.toHaveBeenCalled();
  });
});

describe('mergeCourse and keepCourseSeparate', () => {
  it('merge calls merge_courses(from, into)', async () => {
    expect(await mergeCourse(A, B)).toEqual({ error: false });
    expect(rpc).toHaveBeenCalledWith('merge_courses', { p_from: A, p_into: B });
  });

  it('refuses ids that are not UUIDs, or the same course twice, without calling the database', async () => {
    expect(await mergeCourse('x', B)).toEqual({ error: true });
    expect(await mergeCourse(A, A)).toEqual({ error: true });
    expect(await keepCourseSeparate('nope')).toEqual({ error: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('keep separate calls confirm_course_separate', async () => {
    expect(await keepCourseSeparate(A)).toEqual({ error: false });
    expect(rpc).toHaveBeenCalledWith('confirm_course_separate', { p_course_id: A });
  });
});
