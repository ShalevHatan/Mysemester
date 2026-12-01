import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/cron/sync/route';
import { encryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { createAdminClient } from '@/server/supabase/admin';
import { selectDueSources } from '@/sync/due-sources';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

const FIXTURE = readFileSync('fixtures/moodle/2026-11-29.ics', 'utf8');
const URL_TEXT =
  'https://moodle27.braude.ac.il/calendar/export_execute.php?userid=1&authtoken=crontoken0000&preset_what=all&preset_time=recentupcoming';
const HOUR = 60 * 60 * 1000;

const admin = createAdminClient();

type Row = {
  label: string;
  kind?: 'moodle' | 'yedion';
  status?: 'active' | 'error' | 'disabled';
  last_attempt_at?: string | null;
  locked_until?: string | null;
};

/** Inserts sources for `user` as admin (the sync columns are not user-writable); returns label -> id. */
async function insertSources(user: TestUser, rows: Row[]): Promise<Map<string, string>> {
  const { data, error } = await admin
    .from('calendar_sources')
    .insert(
      rows.map((r) => ({
        user_id: user.id,
        kind: r.kind ?? 'moodle',
        url_host: `${r.label}.cron.example.test`,
        status: r.status ?? 'active',
        last_attempt_at: r.last_attempt_at ?? null,
        locked_until: r.locked_until ?? null,
      })),
    )
    .select('id, url_host');
  if (error || !data) throw new Error(`insert sources failed: ${error?.message}`);
  return new Map(data.map((d) => [d.url_host.split('.')[0], d.id]));
}

describe('scheduled sync (POST /api/cron/sync)', () => {
  let user: TestUser;

  beforeAll(async () => {
    user = await createTestUser('cron');
  });
  afterAll(async () => {
    await deleteTestUser(user.id);
  });
  beforeEach(async () => {
    await admin.from('calendar_sources').delete().eq('user_id', user.id);
    await admin.from('assignments').delete().eq('user_id', user.id);
    await admin.from('courses').delete().eq('user_id', user.id);
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('selects never-tried and >3h-old Moodle sources, oldest first, 20 at most', async () => {
    const now = new Date();
    const old = Array.from({ length: 22 }, (_, k) => ({
      label: `old${String(k).padStart(2, '0')}`,
      last_attempt_at: new Date(Date.UTC(2000, 0, 1, 0, k)).toISOString(),
    }));
    const ids = await insertSources(user, [
      // Inserted newest-first so the order below comes from the query, not the insert.
      ...old.toReversed(),
      { label: 'never', last_attempt_at: null },
      { label: 'justdue', last_attempt_at: new Date(now.getTime() - 3 * HOUR - 60_000).toISOString() },
      { label: 'recent', last_attempt_at: new Date(now.getTime() - 1 * HOUR).toISOString() },
      { label: 'disabled', status: 'disabled', last_attempt_at: null },
      { label: 'yedion', kind: 'yedion', last_attempt_at: null },
    ]);

    const selected = await selectDueSources(admin, now);
    const expected = ['never', ...old.slice(0, 19).map((o) => o.label)].map((l) => ids.get(l));
    expect(selected).toEqual(expected);

    // Without the 22 very old ones, the one just past 3 hours is due and recent/disabled/yedion are not.
    await admin.from('calendar_sources').delete().in('id', old.map((o) => ids.get(o.label)!));
    expect(await selectDueSources(admin, now)).toEqual([ids.get('never'), ids.get('justdue')]);
  });

  it('rejects a call without the bearer secret', async () => {
    const res = await POST(new Request('http://localhost/api/cron/sync', { method: 'POST' }));
    expect(res.status).toBe(401);
  });

  it('syncs the due sources and answers with a numeric tally only', async () => {
    const ids = await insertSources(user, [
      { label: 'good', last_attempt_at: null },
      { label: 'nosecret', last_attempt_at: new Date(Date.UTC(2001, 0, 1)).toISOString() },
      // Another run holds this one right now.
      { label: 'busy', last_attempt_at: null, locked_until: new Date(Date.now() + 60_000).toISOString() },
      { label: 'recent', last_attempt_at: new Date(Date.now() - HOUR).toISOString() },
    ]);
    const good = ids.get('good')!;
    const sealed = encryptSecret(URL_TEXT, loadTokenKey(), 1, `${user.id}:${good}`);
    const put = await admin.from('calendar_source_secrets').insert({
      source_id: good,
      user_id: user.id,
      ciphertext: sealed.ciphertext,
      iv: sealed.iv,
      auth_tag: sealed.authTag,
      key_version: sealed.keyVersion,
    });
    expect(put.error).toBeNull();

    // Moodle answers with the fixture; everything else (Supabase) goes to the real network.
    const realFetch = globalThis.fetch;
    const moodle = vi.fn(async () =>
      new Response(FIXTURE, { status: 200, headers: { 'content-type': 'text/calendar; charset=utf-8' } }),
    );
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      new URL(input instanceof Request ? input.url : input).host === 'moodle27.braude.ac.il'
        ? moodle()
        : realFetch(input, init),
    );

    const res = await POST(
      new Request('http://localhost/api/cron/sync', {
        method: 'POST',
        headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ selected: 3, success: 1, error: 1, skipped: 1 });
    expect(moodle).toHaveBeenCalledTimes(1);

    const { count } = await admin
      .from('assignments')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id);
    expect(count).toBe(8);
    const runs = await admin
      .from('sync_runs')
      .select('source_id, outcome, error_code')
      .eq('user_id', user.id);
    expect(runs.data).toEqual(
      expect.arrayContaining([
        { source_id: good, outcome: 'success', error_code: null },
        { source_id: ids.get('nosecret'), outcome: 'error', error_code: 'no_secret' },
        { source_id: ids.get('busy'), outcome: 'skipped_locked', error_code: 'locked' },
      ]),
    );
    expect(runs.data).toHaveLength(3);

    // The cron log line carries the tally under the right names.
    const lines = vi
      .mocked(process.stdout.write)
      .mock.calls.map((c) => JSON.parse(String(c[0])))
      .filter((l) => l.event === 'cron.sync');
    expect(lines).toEqual([expect.objectContaining({ status: 'success', success: 1, errors: 1, skipped: 1 })]);
    expect(lines[0]).not.toHaveProperty('added');
  });
});
