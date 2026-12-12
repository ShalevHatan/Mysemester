import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/cron/sync/route';
import { encryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { createAdminClient } from '@/server/supabase/admin';
import { selectDueSources } from '@/sync/due-sources';
import { createTestUser, deleteTestUser } from './helpers/users';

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

const HOST = { moodle: 'moodle27.braude.ac.il', yedion: 'info.braude.ac.il' } as const;

/** Users created by insertSources; deleting them cascades to their sources, runs and assignments. */
const owners: string[] = [];

/**
 * Inserts sources as admin (the sync columns are not user-writable); returns label -> { id, owner }.
 * Each kind has one host and a user has one source per (kind, host), so every row gets its own owner.
 */
async function insertSources(rows: Row[]): Promise<Map<string, { id: string; owner: string }>> {
  const out = new Map<string, { id: string; owner: string }>();
  for (const r of rows) {
    const created = await admin.auth.admin.createUser({
      email: `rls-cron-${r.label}-${randomBytes(6).toString('hex')}@example.test`,
      email_confirm: true,
    });
    if (created.error || !created.data.user) throw new Error(`create owner failed: ${created.error?.message}`);
    const owner = created.data.user.id;
    owners.push(owner);
    const kind = r.kind ?? 'moodle';
    const { data, error } = await admin
      .from('calendar_sources')
      .insert({
        user_id: owner,
        kind,
        url_host: HOST[kind],
        status: r.status ?? 'active',
        last_attempt_at: r.last_attempt_at ?? null,
        locked_until: r.locked_until ?? null,
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(`insert source failed: ${error?.message}`);
    out.set(r.label, { id: data.id, owner });
  }
  return out;
}

describe('scheduled sync (POST /api/cron/sync)', () => {
  beforeEach(() => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const id of owners.splice(0)) await deleteTestUser(id);
  });

  it('selects >3h-old Moodle and >6h-old Yedion sources oldest first, never-tried ones last, 20 at most', async () => {
    const now = new Date();
    const old = Array.from({ length: 22 }, (_, k) => ({
      label: `old${String(k).padStart(2, '0')}`,
      last_attempt_at: new Date(Date.UTC(2000, 0, 1, 0, k)).toISOString(),
    }));
    const ids = await insertSources([
      // Inserted newest-first so the order below comes from the query, not the insert.
      ...old.toReversed(),
      { label: 'never', last_attempt_at: null },
      { label: 'justdue', last_attempt_at: new Date(now.getTime() - 3 * HOUR - 60_000).toISOString() },
      { label: 'recent', last_attempt_at: new Date(now.getTime() - 1 * HOUR).toISOString() },
      { label: 'disabled', status: 'disabled', last_attempt_at: null },
      // The Yedion is synced every 6 hours, not every 3.
      { label: 'yedion4h', kind: 'yedion', last_attempt_at: new Date(now.getTime() - 4 * HOUR).toISOString() },
      { label: 'yedion7h', kind: 'yedion', last_attempt_at: new Date(now.getTime() - 7 * HOUR).toISOString() },
    ]);

    const selected = await selectDueSources(admin, now);
    // A never-tried source waits behind the ones that are due: connecting already synced it once.
    const expected = old.slice(0, 20).map((o) => ids.get(o.label)?.id);
    expect(selected).toEqual(expected);

    // Without the 22 very old ones: the Moodle source just past 3 hours and the Yedion source
    // past 6 hours are due; recent, disabled and the 4-hour-old Yedion source are not.
    await admin.from('calendar_sources').delete().in('id', old.map((o) => ids.get(o.label)!.id));
    expect(await selectDueSources(admin, now)).toEqual(
      ['yedion7h', 'justdue', 'never'].map((l) => ids.get(l)?.id),
    );
  });

  it('rejects a call without the bearer secret', async () => {
    const res = await POST(new Request('http://localhost/api/cron/sync', { method: 'POST' }));
    expect(res.status).toBe(401);
  });

  it('syncs the due sources and answers with a numeric tally only', async () => {
    const ids = await insertSources([
      { label: 'good', last_attempt_at: null },
      { label: 'nosecret', last_attempt_at: new Date(Date.UTC(2001, 0, 1)).toISOString() },
      // Another run holds this one right now.
      { label: 'busy', last_attempt_at: null, locked_until: new Date(Date.now() + 60_000).toISOString() },
      { label: 'recent', last_attempt_at: new Date(Date.now() - HOUR).toISOString() },
    ]);
    const { id: good, owner: goodOwner } = ids.get('good')!;
    const sealed = encryptSecret(URL_TEXT, loadTokenKey(), 1, `${goodOwner}:${good}`);
    const put = await admin.from('calendar_source_secrets').insert({
      source_id: good,
      user_id: goodOwner,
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
      .eq('user_id', goodOwner);
    expect(count).toBe(8);
    const runs = await admin
      .from('sync_runs')
      .select('source_id, outcome, error_code')
      .in('source_id', [...ids.values()].map((v) => v.id));
    expect(runs.data).toEqual(
      expect.arrayContaining([
        { source_id: good, outcome: 'success', error_code: null },
        { source_id: ids.get('nosecret')?.id, outcome: 'error', error_code: 'no_secret' },
        { source_id: ids.get('busy')?.id, outcome: 'skipped_locked', error_code: 'locked' },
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

describe('isScheduledSyncLate', () => {
  it('is late once an enabled source was not tried for twice its pace, and not for a disabled one', async () => {
    const { isScheduledSyncLate } = await import('@/sync/sync-health');
    const admin = createAdminClient();
    const user = await createTestUser('health');
    try {
      const old = new Date(Date.now() - 7 * 3_600_000).toISOString();
      const { data } = await admin
        .from('calendar_sources')
        .insert({ user_id: user.id, kind: 'moodle', url_host: 'moodle27.braude.ac.il', last_attempt_at: old, status: 'disabled' })
        .select('id')
        .single();
      const lateBefore = await isScheduledSyncLate(Date.now());
      await admin.from('calendar_sources').update({ status: 'active' }).eq('id', data!.id);
      expect(await isScheduledSyncLate(Date.now())).toBe(true);
      // The disabled source alone did not make it late (other tests' sources are fresh or gone).
      expect(lateBefore).toBe(false);
    } finally {
      await deleteTestUser(user.id);
    }
  });
});
