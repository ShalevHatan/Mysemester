import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeCourseName } from '@/domain/course-name';
import { mapMoodleCalendar } from '@/ical/moodle';
import { mapYedionCalendar } from '@/ical/yedion';
import { encryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { createAdminClient } from '@/server/supabase/admin';
import { YEDION_MEDIA_TYPES } from '@/sync/fetch-ical';
import { runSourceSync } from '@/sync/run-source-sync';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

const YEDION = readFileSync('fixtures/yedion/2026-12-01.ics', 'utf8');
const MOODLE = readFileSync('fixtures/moodle/2026-11-29.ics', 'utf8');
const EMPTY_CALENDAR = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//test//EN\r\nEND:VCALENDAR\r\n';
const INNER_ID = '424242';
const TOKEN = 'yedTOKENsecret0000';
const YEDION_URL = `https://info.braude.ac.il/yedion/fireflyweb.aspx?prgname=PublicHours&Google_InnerID=${INNER_ID}&Google_Token=${TOKEN}&Google_Population=S`;
const MOODLE_URL =
  'https://moodle27.braude.ac.il/calendar/export_execute.php?userid=1&authtoken=yedmoodletoken0&preset_what=all&preset_time=recentupcoming';

/** A fetch that answers with this calendar. */
const respond = (body: string) =>
  (async () =>
    new Response(body, {
      status: 200,
      headers: { 'content-type': `${YEDION_MEDIA_TYPES[0]}; charset=utf-8` },
    })) as unknown as typeof fetch;

const admin = createAdminClient();

/** The real connect path: the user inserts the row and stores the sealed link through the definer RPC. */
async function connect(user: TestUser, kind: 'moodle' | 'yedion'): Promise<string> {
  const host = kind === 'yedion' ? 'info.braude.ac.il' : 'moodle27.braude.ac.il';
  const inserted = await user.client
    .from('calendar_sources')
    .insert({ user_id: user.id, kind, url_host: host })
    .select('id')
    .single();
  if (inserted.error || !inserted.data) throw new Error(`insert source failed: ${inserted.error?.message}`);
  const id = inserted.data.id;
  const sealed = encryptSecret(kind === 'yedion' ? YEDION_URL : MOODLE_URL, loadTokenKey(), 1, `${user.id}:${id}`);
  const put = await user.client.rpc('put_source_secret', {
    p_source_id: id,
    p_ciphertext: sealed.ciphertext,
    p_iv: sealed.iv,
    p_auth_tag: sealed.authTag,
    p_key_version: sealed.keyVersion,
  });
  if (put.error) throw new Error(`put secret failed: ${put.error.message}`);
  return id;
}

/** How many rows the user has in a table. */
async function count(
  table: 'class_sessions' | 'exams' | 'calendar_markers' | 'terms' | 'courses' | 'course_aliases',
  userId: string,
): Promise<number> {
  const { count: n, error } = await admin
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);
  if (error) throw error;
  return n ?? 0;
}

describe('Yedion sync against local Supabase', () => {
  let user: TestUser;
  let out: string;

  beforeAll(async () => {
    user = await createTestUser('yedion');
  });
  afterAll(async () => {
    await deleteTestUser(user.id);
  });
  beforeEach(async () => {
    await admin.from('calendar_sources').delete().eq('user_id', user.id);
    await admin.from('exams').delete().eq('user_id', user.id);
    await admin.from('calendar_markers').delete().eq('user_id', user.id);
    await admin.from('courses').delete().eq('user_id', user.id);
    await admin.from('terms').delete().eq('user_id', user.id);
    out = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      out += String(chunk);
      return true;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('connect -> sync: 195 sessions, 6 exams, 1 term; the run is recorded; logs carry no secret', async () => {
    const id = await connect(user, 'yedion');
    const r = await runSourceSync(id, { fetchImpl: respond(YEDION), minInterval: '2 minutes' });
    expect(r.outcome).toBe('success');
    expect(r.counts).toMatchObject({ sessions: 195, exams: 6, markers: 14, terms: 1, skipped: 0 });
    expect(r.counts).toMatchObject({ seen: 195 + 6 + 14, coursesCreated: 7, coursesMatched: 0 });
    expect(Object.keys(r.counts ?? {}).sort()).toEqual(
      [
        'coursesCreated',
        'coursesMatched',
        'examsMissingFlagged',
        'exams',
        'markers',
        'seen',
        'sessions',
        'sessionsDeleted',
        'skipped',
        'terms',
      ].sort(),
    );

    expect(await count('class_sessions', user.id)).toBe(195);
    expect(await count('exams', user.id)).toBe(6);
    expect(await count('calendar_markers', user.id)).toBe(14);
    expect(await count('terms', user.id)).toBe(1);
    expect(await count('courses', user.id)).toBe(7);

    // The user reads own rows through RLS.
    const mine = await user.client.from('class_sessions').select('id', { count: 'exact', head: true });
    expect(mine.count).toBe(195);

    const src = await admin.from('calendar_sources').select('status, last_success_at, locked_until').eq('id', id).single();
    expect(src.data).toMatchObject({ status: 'active', locked_until: null });
    expect(src.data?.last_success_at).not.toBeNull();
    const runs = await admin.from('sync_runs').select('outcome, counts').eq('source_id', id);
    expect(runs.data).toEqual([{ outcome: 'success', counts: r.counts }]);

    // A second identical sync writes nothing new.
    const again = await runSourceSync(id, { fetchImpl: respond(YEDION) });
    expect(again.counts).toMatchObject({ sessions: 0, exams: 0, markers: 0, terms: 0, coursesCreated: 0 });

    expect(out).toContain('"event":"sync.run"');
    for (const secret of [TOKEN, INNER_ID, 'Google_Token', 'Google_InnerID', 'fireflyweb', 'info.braude', 'VCALENDAR']) {
      expect(out).not.toContain(secret);
    }
  });

  it('after Moodle and the Yedion, courses match by name and the rest stay separate', async () => {
    const moodleId = await connect(user, 'moodle');
    const yedionId = await connect(user, 'yedion');
    expect((await runSourceSync(moodleId, { fetchImpl: respond(MOODLE) })).outcome).toBe('success');
    const r = await runSourceSync(yedionId, { fetchImpl: respond(YEDION) });
    expect(r.outcome).toBe('success');

    // Expected numbers come from the two fixtures themselves.
    const moodleKeys = new Map(
      mapMoodleCalendar(MOODLE).items.map((i) => [normalizeCourseName(i.course.name), i.course.code]),
    );
    const y = mapYedionCalendar(YEDION);
    const yedionKeys = new Set([...y.sessions, ...y.exams].map((s) => s.course.nameKey));
    const matched = [...yedionKeys].filter((k) => moodleKeys.has(k));
    const yedionOnly = [...yedionKeys].filter((k) => !moodleKeys.has(k));
    // Today's fixtures: 4 Moodle courses, 7 Yedion names, 3 matched by name, so 4 + 7 - 3 = 8.
    expect(moodleKeys.size + yedionKeys.size - matched.length).toBe(8);

    expect(r.counts).toMatchObject({ coursesMatched: matched.length, coursesCreated: yedionOnly.length });
    // Physics is then joined by its words (below), so one course fewer.
    expect(await count('courses', user.id)).toBe(moodleKeys.size + yedionOnly.length - 1);

    const aliases = await admin
      .from('course_aliases')
      .select('source, name_key, confirmed, course_id, courses!inner(code)')
      .eq('user_id', user.id);
    expect(aliases.error).toBeNull();
    const yedion = new Map(
      (aliases.data ?? []).filter((a) => a.source === 'yedion').map((a) => [a.name_key, a] as const),
    );
    for (const k of matched) {
      expect(yedion.get(k)).toMatchObject({ confirmed: true, courses: { code: moodleKeys.get(k) } });
    }
    // The physics pair: different names, but every word of the Moodle name is in the Yedion
    // one and no other course fits, so it is joined without asking. The rest stay separate.
    const physicsMoodle = 'פיזיקה להנדסת תכנה';
    const physicsYedion = "פיזיקה להנדסת תכנה ל'";
    expect(moodleKeys.has(physicsMoodle)).toBe(true);
    expect(yedionOnly).toContain(physicsYedion);
    expect(yedion.get(physicsYedion)).toMatchObject({ confirmed: true, courses: { code: moodleKeys.get(physicsMoodle) } });
    for (const k of yedionOnly.filter((k) => k !== physicsYedion)) {
      expect(yedion.get(k)).toMatchObject({ confirmed: false, courses: { code: null } });
    }

    // The term is assigned to every course that has dated items inside it.
    const courses = await admin.from('courses').select('term_id').eq('user_id', user.id);
    expect((courses.data ?? []).every((c) => c.term_id !== null)).toBe(true);
  });

  it('with the Yedion first, the Moodle sync joins the physics pair by its words', async () => {
    const yedionId = await connect(user, 'yedion');
    const moodleId = await connect(user, 'moodle');
    expect((await runSourceSync(yedionId, { fetchImpl: respond(YEDION) })).outcome).toBe('success');
    expect((await runSourceSync(moodleId, { fetchImpl: respond(MOODLE) })).outcome).toBe('success');
    const physics = await admin
      .from('course_aliases')
      .select('confirmed, courses!inner(code)')
      .eq('user_id', user.id)
      .eq('source', 'yedion')
      .eq('name_key', "פיזיקה להנדסת תכנה ל'")
      .single();
    expect(physics.data).toMatchObject({ confirmed: true, courses: { code: '61181' } });
    // The related course keeps waiting: לפיזיקה is not פיזיקה.
    const intro = await admin
      .from('course_aliases')
      .select('confirmed')
      .eq('user_id', user.id)
      .eq('source', 'yedion')
      .eq('name_key', 'מבוא לפיזיקה אקדמית להנדסת תכנה')
      .single();
    expect(intro.data).toMatchObject({ confirmed: false });
  });

  it('a 200 text/calendar body that is not a calendar is error/parse and writes nothing', async () => {
    const id = await connect(user, 'yedion');
    const r = await runSourceSync(id, { fetchImpl: respond('<html>login</html>') });
    expect(r).toEqual({ outcome: 'error', code: 'parse' });
    for (const t of ['class_sessions', 'exams', 'calendar_markers', 'terms', 'courses', 'course_aliases'] as const) {
      expect(await count(t, user.id)).toBe(0);
    }
  });

  it('a first export in which no event can be read is error/unrecognized and writes nothing', async () => {
    const id = await connect(user, 'yedion');
    const foreign = YEDION.replaceAll('TZID=Asia/Jerusalem', 'TZID=Europe/London');
    expect(foreign).not.toBe(YEDION);
    expect(await runSourceSync(id, { fetchImpl: respond(foreign) })).toEqual({ outcome: 'error', code: 'unrecognized' });
    expect(await count('class_sessions', user.id)).toBe(0);
  });

  it('an empty export after one with events is error/empty_export and changes nothing', async () => {
    const id = await connect(user, 'yedion');
    expect((await runSourceSync(id, { fetchImpl: respond(YEDION) })).outcome).toBe('success');
    const snapshot = async () => ({
      sessions: (await admin.from('class_sessions').select('id, starts_at').eq('user_id', user.id).order('id')).data,
      exams: (await admin.from('exams').select('id, missing_since').eq('user_id', user.id).order('id')).data,
      markers: await count('calendar_markers', user.id),
    });
    const before = await snapshot();
    const src0 = await admin.from('calendar_sources').select('last_success_at').eq('id', id).single();

    const r = await runSourceSync(id, { fetchImpl: respond(EMPTY_CALENDAR) });
    expect(r).toEqual({ outcome: 'error', code: 'empty_export' });
    expect(await snapshot()).toEqual(before);
    expect(before.sessions).toHaveLength(195);
    expect(before.exams?.every((e) => e.missing_since === null)).toBe(true);

    const src = await admin
      .from('calendar_sources')
      .select('last_error_code, last_success_at')
      .eq('id', id)
      .single();
    expect(src.data).toEqual({ last_error_code: 'empty_export', last_success_at: src0.data?.last_success_at });
    const last = await admin
      .from('sync_runs')
      .select('outcome, error_code')
      .eq('source_id', id)
      .order('finished_at', { ascending: false })
      .limit(1)
      .single();
    expect(last.data).toEqual({ outcome: 'error', error_code: 'empty_export' });
  });

  it('a first-ever empty export still applies (no earlier success to compare with)', async () => {
    const id = await connect(user, 'yedion');
    const r = await runSourceSync(id, { fetchImpl: respond(EMPTY_CALENDAR) });
    expect(r.outcome).toBe('success');
    expect(r.counts).toMatchObject({ seen: 0 });
    // And an empty export after an empty success applies too: nothing was there to lose.
    expect((await runSourceSync(id, { fetchImpl: respond(EMPTY_CALENDAR) })).outcome).toBe('success');
  });

  it('a Moodle link stored on a Yedion source is refused before any fetch', async () => {
    const inserted = await user.client
      .from('calendar_sources')
      .insert({ user_id: user.id, kind: 'yedion', url_host: 'info.braude.ac.il' })
      .select('id')
      .single();
    const id = inserted.data!.id;
    const sealed = encryptSecret(MOODLE_URL, loadTokenKey(), 1, `${user.id}:${id}`);
    await user.client.rpc('put_source_secret', {
      p_source_id: id,
      p_ciphertext: sealed.ciphertext,
      p_iv: sealed.iv,
      p_auth_tag: sealed.authTag,
      p_key_version: sealed.keyVersion,
    });
    const fetchSpy = vi.fn(respond(MOODLE));
    expect(await runSourceSync(id, { fetchImpl: fetchSpy as unknown as typeof fetch })).toEqual({
      outcome: 'error',
      code: 'invalid_url',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
