import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAdminClient } from '@/server/supabase/admin';
import { encryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { runSourceSync } from '@/sync/run-source-sync';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

const FIXTURE = readFileSync('fixtures/moodle/2026-11-29.ics', 'utf8');
const TOKEN = 'tok3nSECRETdeadbeef';
const URL_TEXT = `https://moodle27.braude.ac.il/calendar/export_execute.php?userid=9876543210&authtoken=${TOKEN}&preset_what=all&preset_time=recentupcoming`;

/** A calendar reply, as Moodle sends one. */
const ics = (body: string) =>
  new Response(body, { status: 200, headers: { 'content-type': 'text/calendar; charset=utf-8' } });
/** A fetch that always answers with the fixture. */
const okFetch = (async () => ics(FIXTURE)) as unknown as typeof fetch;

const admin = createAdminClient();

/** A Moodle source of the user with a sealed link; `aadOverride` seals it under another aad. */
async function seedSource(user: TestUser, aadOverride?: string): Promise<string> {
  const { data, error } = await user.client
    .from('calendar_sources')
    .insert({ user_id: user.id, kind: 'moodle', url_host: 'moodle27.braude.ac.il' })
    .select('id')
    .single();
  if (error || !data) throw new Error(`seed source failed: ${error?.message}`);
  const sealed = encryptSecret(URL_TEXT, loadTokenKey(), 1, aadOverride ?? `${user.id}:${data.id}`);
  const put = await admin.from('calendar_source_secrets').insert({
    source_id: data.id,
    user_id: user.id,
    ciphertext: sealed.ciphertext,
    iv: sealed.iv,
    auth_tag: sealed.authTag,
    key_version: sealed.keyVersion,
  });
  if (put.error) throw new Error(`seed secret failed: ${put.error.message}`);
  return data.id;
}

/** The source's sync state, read with the admin client. */
async function source(id: string) {
  const { data } = await admin
    .from('calendar_sources')
    .select('status, consecutive_failures, last_error_code, last_success_at, locked_until')
    .eq('id', id)
    .single();
  return data!;
}

/** How many rows the user has in a table. */
async function count(table: 'assignments' | 'courses', userId: string): Promise<number> {
  const { count: n, error } = await admin
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  if (error) throw error;
  return n ?? 0;
}

describe('runSourceSync against local Supabase', () => {
  let user: TestUser;
  let out: string;

  beforeAll(async () => {
    user = await createTestUser('sync');
  });
  afterAll(async () => {
    await deleteTestUser(user.id);
  });

  beforeEach(async () => {
    // Every test starts from a clean slate for this user.
    await admin.from('calendar_sources').delete().eq('user_id', user.id);
    await admin.from('assignments').delete().eq('user_id', user.id);
    await admin.from('courses').delete().eq('user_id', user.id);
    out = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      out += String(chunk);
      return true;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('first run succeeds with 8 assignments in 4 courses, and releases the lock', async () => {
    const id = await seedSource(user);
    const r = await runSourceSync(id, { fetchImpl: okFetch });
    expect(r).toEqual({
      outcome: 'success',
      counts: { added: 8, updated: 0, dueChanged: 0, missingFlagged: 0, skipped: 0, seen: 8 },
    });
    expect(await count('assignments', user.id)).toBe(8);
    expect(await count('courses', user.id)).toBe(4);
    const s = await source(id);
    expect(s).toMatchObject({ status: 'active', consecutive_failures: 0, locked_until: null });
    expect(s.last_success_at).not.toBeNull();

    const runs = await admin.from('sync_runs').select('outcome, counts').eq('source_id', id);
    expect(runs.data).toEqual([{ outcome: 'success', counts: r.counts }]);

    // Every item and every course carries a link into Moodle.
    const links = await admin.from('assignments').select('source_uid, moodle_url').eq('user_id', user.id);
    for (const a of links.data!) {
      const eventId = a.source_uid!.split('@')[0];
      expect(a.moodle_url).toMatch(
        new RegExp(`^https://moodle27\\.braude\\.ac\\.il/calendar/view\\.php\\?view=day&time=\\d+#event_${eventId}$`),
      );
    }
    const physics = await admin.from('courses').select('moodle_url').eq('user_id', user.id).eq('code', '61181').single();
    expect(physics.data?.moodle_url).toBe(
      `https://moodle27.braude.ac.il/course/view.php?name=${encodeURIComponent('פיזיקה להנדסת תכנה (2027_1_6_61181)')}`,
    );
    const unlinked = await admin
      .from('courses')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .is('moodle_url', null);
    expect(unlinked.count).toBe(0);

    const again = await runSourceSync(id, { fetchImpl: okFetch });
    expect(again.counts).toMatchObject({ added: 0, updated: 0 });
    expect(await count('assignments', user.id)).toBe(8);
  });

  it('two concurrent runs: one succeeds, one is skipped by the lock, still 8 rows', async () => {
    const id = await seedSource(user);
    // A slow fetch keeps the first run's lock held while the second one claims,
    // even when a cold connection delays the second claim.
    const slowFetch = (async () => {
      await new Promise((r) => setTimeout(r, 500));
      return ics(FIXTURE);
    }) as unknown as typeof fetch;
    const results = await Promise.all([
      runSourceSync(id, { fetchImpl: slowFetch }),
      runSourceSync(id, { fetchImpl: slowFetch }),
    ]);
    expect(results.map((r) => r.outcome).sort()).toEqual(['skipped_locked', 'success']);
    expect(results.find((r) => r.outcome === 'skipped_locked')).toEqual({ outcome: 'skipped_locked', code: 'locked' });
    expect(await count('assignments', user.id)).toBe(8);
    expect((await source(id)).locked_until).toBeNull();
  });

  it('a user-started sync within 2 minutes of the last attempt is skipped as cooldown', async () => {
    const id = await seedSource(user);
    expect((await runSourceSync(id, { fetchImpl: okFetch })).outcome).toBe('success');
    const fetchSpy = vi.fn(okFetch);
    expect(
      await runSourceSync(id, { fetchImpl: fetchSpy as unknown as typeof fetch, minInterval: '2 minutes' }),
    ).toEqual({ outcome: 'skipped_locked', code: 'cooldown' });
    expect(fetchSpy).not.toHaveBeenCalled();
    // The refused try is answered, not stored: pressing "refresh" again and again adds no rows.
    const runs = await admin.from('sync_runs').select('outcome').eq('source_id', id);
    expect(runs.data).toEqual([{ outcome: 'success' }]);
    // The scheduled sync (interval 0) is not held back by the cooldown.
    expect((await runSourceSync(id, { fetchImpl: okFetch })).outcome).toBe('success');
  });

  it('a third sync against a host already running two is skipped as host_busy', async () => {
    const id = await seedSource(user);
    const other = await createTestUser('sync-host');
    const third = await createTestUser('sync-host-2');
    try {
      // Two other users' Moodle syncs are running on the same host. The cap counts
      // sources of the claimed kind by host, whoever owns them; a running Yedion
      // sync never counts against Moodle.
      const inAMinute = new Date(Date.now() + 60_000).toISOString();
      const notMoodle = await admin
        .from('calendar_sources')
        .insert({ user_id: user.id, kind: 'yedion', url_host: 'info.braude.ac.il', locked_until: inAMinute });
      expect(notMoodle.error).toBeNull();
      const busy = await admin.from('calendar_sources').insert([
        { user_id: other.id, kind: 'moodle', url_host: 'moodle27.braude.ac.il', locked_until: inAMinute },
        { user_id: third.id, kind: 'moodle', url_host: 'moodle27.braude.ac.il', locked_until: inAMinute },
      ]);
      expect(busy.error).toBeNull();
      const fetchSpy = vi.fn(okFetch);
      expect(await runSourceSync(id, { fetchImpl: fetchSpy as unknown as typeof fetch })).toEqual({
        outcome: 'skipped_locked',
        code: 'host_busy',
      });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      await deleteTestUser(other.id);
      await deleteTestUser(third.id);
    }
  });

  it('a 303 to the login page is error/auth_or_moved and counts one failure', async () => {
    const id = await seedSource(user);
    const redirect = (async () =>
      new Response(null, {
        status: 303,
        headers: { location: 'https://moodle27.braude.ac.il/login/index.php' },
      })) as unknown as typeof fetch;
    const r = await runSourceSync(id, { fetchImpl: redirect });
    expect(r).toEqual({ outcome: 'error', code: 'auth_or_moved' });
    expect(await source(id)).toMatchObject({
      status: 'active',
      consecutive_failures: 1,
      last_error_code: 'auth_or_moved',
      locked_until: null,
    });
    const runs = await admin.from('sync_runs').select('outcome, error_code').eq('source_id', id);
    expect(runs.data).toEqual([{ outcome: 'error', error_code: 'auth_or_moved' }]);
  });

  it('a 200 login page (not text/calendar) is error/bad_content_type', async () => {
    const id = await seedSource(user);
    const html = (async () =>
      new Response('<html>login</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })) as unknown as typeof fetch;
    expect(await runSourceSync(id, { fetchImpl: html })).toEqual({
      outcome: 'error',
      code: 'bad_content_type',
    });
  });

  it('one event that cannot be read is skipped and counted; the rest of the calendar is applied', async () => {
    const id = await seedSource(user);
    // Only Asia/Jerusalem is supported: an event in another time zone is never guessed.
    const tz = FIXTURE.replace('DTSTART:20261126T060000Z', 'DTSTART;TZID=Europe/London:20261126T060000');
    expect(tz).not.toBe(FIXTURE);
    const r = await runSourceSync(id, { fetchImpl: (async () => ics(tz)) as unknown as typeof fetch });
    expect(r.outcome).toBe('success');
    expect(r.counts).toMatchObject({ added: 7, skipped: 1 });
    expect(await count('assignments', user.id)).toBe(7);
  });

  it('a calendar in which nothing is recognized is error/unrecognized: nothing is written or flagged missing', async () => {
    const id = await seedSource(user);
    expect((await runSourceSync(id, { fetchImpl: okFetch })).outcome).toBe('success');
    // The same export from a Moodle whose language is not Hebrew: every summary is in another language.
    const english = FIXTURE.replace(/^SUMMARY:.*$/gm, 'SUMMARY:Homework is due');
    const r = await runSourceSync(id, { fetchImpl: (async () => ics(english)) as unknown as typeof fetch });
    expect(r).toEqual({ outcome: 'error', code: 'unrecognized' });
    const flagged = await admin
      .from('assignments')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .not('missing_since', 'is', null);
    expect(flagged.count).toBe(0);
    expect(await count('assignments', user.id)).toBe(8);
    expect((await source(id)).last_error_code).toBe('unrecognized');
  });

  it('a 200 text/calendar body that is not a calendar is error/parse and flags nothing missing', async () => {
    const id = await seedSource(user);
    expect((await runSourceSync(id, { fetchImpl: okFetch })).outcome).toBe('success');
    const r = await runSourceSync(id, { fetchImpl: (async () => ics('')) as unknown as typeof fetch });
    expect(r).toEqual({ outcome: 'error', code: 'parse' });
    const flagged = await admin
      .from('assignments')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .not('missing_since', 'is', null);
    expect(flagged.count).toBe(0);
  });

  it('the fifth consecutive failure marks the source as error; success resets it', async () => {
    const id = await seedSource(user);
    await admin.from('calendar_sources').update({ consecutive_failures: 4 }).eq('id', id);
    const down = (async () => new Response('x', { status: 503 })) as unknown as typeof fetch;
    expect(await runSourceSync(id, { fetchImpl: down })).toEqual({ outcome: 'error', code: 'http_5xx' });
    expect(await source(id)).toMatchObject({ status: 'error', consecutive_failures: 5 });

    expect((await runSourceSync(id, { fetchImpl: okFetch })).outcome).toBe('success');
    expect(await source(id)).toMatchObject({
      status: 'active',
      consecutive_failures: 0,
      last_error_code: null,
    });
  });

  it('a disabled source is skipped, stays disabled, and nothing is written', async () => {
    const id = await seedSource(user);
    await admin.from('calendar_sources').update({ status: 'disabled' }).eq('id', id);
    const fetchSpy = vi.fn(okFetch);
    expect(await runSourceSync(id, { fetchImpl: fetchSpy as unknown as typeof fetch })).toEqual({
      outcome: 'skipped_locked',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect((await source(id)).status).toBe('disabled');
    expect(await count('assignments', user.id)).toBe(0);
  });

  it('an error source that now succeeds becomes active', async () => {
    const id = await seedSource(user);
    await admin.from('calendar_sources').update({ status: 'error', consecutive_failures: 7 }).eq('id', id);
    expect((await runSourceSync(id, { fetchImpl: okFetch })).outcome).toBe('success');
    expect(await source(id)).toMatchObject({ status: 'active', consecutive_failures: 0 });
  });

  it('a secret sealed for another row does not decrypt (AAD binding)', async () => {
    const id = await seedSource(user, `${user.id}:00000000-0000-0000-0000-000000000000`);
    const fetchSpy = vi.fn(okFetch);
    expect(await runSourceSync(id, { fetchImpl: fetchSpy as unknown as typeof fetch })).toEqual({
      outcome: 'error',
      code: 'decrypt',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('logs only ids, codes and counts: never the token, URL or body', async () => {
    const id = await seedSource(user);
    await runSourceSync(id, { fetchImpl: okFetch });
    await runSourceSync(id, {
      fetchImpl: (async () => new Response(null, { status: 302 })) as unknown as typeof fetch,
    });
    expect(out).toContain('"event":"sync.run"');
    expect(out).toContain(id);
    for (const secret of [TOKEN, 'authtoken', '9876543210', 'export_execute', 'VCALENDAR', 'moodle27']) {
      expect(out).not.toContain(secret);
    }
    const lines = out.trim().split('\n').map((l) => JSON.parse(l));
    expect(lines.map((l) => l.status)).toEqual(['success', 'error']);
    expect(lines[0]).toMatchObject({ sourceId: id, userId: user.id, added: 8 });
    expect(typeof lines[0].runId).toBe('string');
    expect(typeof lines[0].durationMs).toBe('number');
  });

  it('an unknown source is an error, not a lock skip', async () => {
    expect(await runSourceSync('00000000-0000-0000-0000-0000000000ff', { fetchImpl: okFetch })).toEqual({
      outcome: 'error',
      code: 'source_not_found',
    });
  });
});
