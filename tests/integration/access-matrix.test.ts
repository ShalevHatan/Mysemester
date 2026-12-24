import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, API, PUBLISHABLE, rest, rows, type Reply } from './helpers/rest';
import { createAnonClient, createTestUser, deleteTestUser, type TestUser } from './helpers/users';

// The pre-launch security review's cross-account probe, kept as a test
// (docs/security/pre-launch-review.md, hunt-idor). Three attackers go straight at the API,
// around the app's Server Actions: a signed-in student, a demo (anonymous) session, and no
// session at all. None of them may read, change, delete or add to another student's rows.
//
// The table and function lists are checked against what the API exposes, so a new table or
// function fails here until it is added to the matrix.

/** Refused outright, or answered with no rows: either way nothing of the victim's was touched. */
const untouched = (r: Reply): boolean => r.status >= 400 || (r.status < 300 && rows(r).length === 0);

const TABLES = [
  'activity_log', 'assignments', 'calendar_markers', 'calendar_source_secrets', 'calendar_sources', 'class_sessions',
  'course_aliases', 'courses', 'daily_visits', 'exams', 'notes', 'practice_sheets', 'profiles', 'push_deliveries', 'push_subscriptions',
  'reminder_settings', 'reminder_states', 'session_hides', 'study_allocations', 'sync_runs', 'terms', 'unavailable_blocks', 'unavailable_exceptions',
] as const;
// Tables that belong to no student: the owner's dashboard counts (ADR-0019). Nobody reads or writes them through the API.
const SHARED_TABLES = ['demo_daily'] as const;
/** The column that names a row's owner: `id` in profiles, `user_id` everywhere else. */
const ownerColumn = (table: string) => (table === 'profiles' ? 'id' : 'user_id');

// A column the student may update on their own rows (from the column grants): the write aimed
// at the victim's rows uses it, so a refusal comes from row security and not from a missing grant.
const UPDATABLE: Record<string, Record<string, unknown>> = {
  assignments: { status: 'done' },
  calendar_sources: { status: 'disabled' },
  courses: { moodle_url: 'https://moodle27.braude.ac.il/x' },
  notes: { body: 'changed by someone else' },
  practice_sheets: { label: 'changed by someone else' },
  reminder_settings: { enabled: false },
  reminder_states: { snooze_count: 9 },
  study_allocations: { duration_minutes: 5 },
  unavailable_blocks: { title: 'changed' },
  unavailable_exceptions: { cancelled: false },
};

// Functions a student may call, and the ones that are the sync's or internal.
const STUDENT_FUNCTIONS = ['confirm_course_separate', 'course_name_key', 'course_words', 'create_manual_item', 'delete_manual_item', 'mark_allocation', 'mark_welcome_seen', 'merge_courses', 'moodle_link', 'note_source_connect', 'put_source_secret', 'record_visit', 'unmark_allocation', 'update_manual_item'];
const SERVICE_FUNCTIONS = ['admin_stats', 'admin_users', 'apply_moodle_sync', 'apply_yedion_sync', 'auto_match_courses', 'auto_match_user_courses', 'claim_source_sync', 'course_palette', 'demo_accounts_full', 'due_sources', 'log_activity', 'merge_courses_for'];

type Seeded = { courseId: string; assignmentId: string; noteId: string; sheetId: string; sourceId: string; blockId: string };

/** A row in each of the student's tables, for the other student to aim at. */
async function seed(userId: string): Promise<Seeded> {
  const insert = async (table: string, body: Record<string, unknown>): Promise<{ id: string }> => {
    const r = await admin(table, { method: 'POST', body: { user_id: userId, ...body } });
    if (r.status >= 300) throw new Error(`seed ${table}: ${JSON.stringify(r.body)}`);
    return rows(r)[0] as { id: string };
  };
  await insert('terms', { label: 'T', starts_on: '2026-10-01', ends_on: '2027-02-01' });
  const course = await insert('courses', { name: `Course ${userId.slice(0, 6)}`, color: '#123456' });
  const assignment = await insert('assignments', { course_id: course.id, source: 'manual', kind: 'task', title: 'private task', due_at: '2027-01-01T10:00:00Z' });
  const note = await insert('notes', { course_id: course.id, body: 'private note' });
  const sheet = await insert('practice_sheets', { course_id: course.id, label: 'sheet 1' });
  const source = await insert('calendar_sources', { kind: 'moodle', url_host: 'moodle27.braude.ac.il' });
  await insert('calendar_source_secrets', { source_id: source.id, ciphertext: 'Y2lwaGVy', iv: 'aXY=', auth_tag: 'dGFn', key_version: 1 });
  await insert('sync_runs', { source_id: source.id, outcome: 'success' });
  const block = await insert('unavailable_blocks', { start_date: '2026-12-10', start_time: '10:00', end_time: '11:00', title: 'private block' });
  await insert('unavailable_exceptions', { block_id: block.id, original_date: '2026-12-10', cancelled: true });
  await insert('study_allocations', { course_id: course.id, day: '2026-12-11', duration_minutes: 60 });
  await insert('session_hides', { course_id: course.id, session_type: 'lecture', weekday: 2, start_time: '10:00' });
  await insert('daily_visits', { day: '2026-12-10' });
  await insert('reminder_states', { reminder_key: 'k1' });
  await insert('reminder_settings', { reminder_type: 'overdue_open', enabled: true });
  const sub = await insert('push_subscriptions', { endpoint: `https://fcm.googleapis.com/fcm/send/${userId}`, p256dh: 'k', auth: 's' });
  await insert('push_deliveries', { delivery_key: 'd1', subscription_id: sub.id });
  await insert('exams', { source: 'manual', course_id: course.id, kind: 'other', starts_at: '2027-02-01T09:00:00Z' });
  await insert('class_sessions', { source_id: source.id, source_uid: 'u1', course_id: course.id, starts_at: '2026-12-12T08:00:00Z', ends_at: '2026-12-12T10:00:00Z' });
  await insert('course_aliases', { course_id: course.id, source: 'moodle', raw_name: 'x', name_key: 'x' });
  await insert('calendar_markers', { source_uid: 'm1', kind: 'holiday', title: 'h', starts_at: '2026-12-20T00:00:00Z', ends_at: '2026-12-21T00:00:00Z' });
  return { courseId: course.id, assignmentId: assignment.id, noteId: note.id, sheetId: sheet.id, sourceId: source.id, blockId: block.id };
}

/** The student's rows per table, as text, to compare before and after. */
async function snapshot(userId: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const table of TABLES) {
    const r = await admin(`${table}?${ownerColumn(table)}=eq.${userId}&order=${table === 'profiles' ? 'id' : 'created_at'}`);
    // Not every table has created_at; the order only has to be stable.
    const stable = r.status < 300 ? r : await admin(`${table}?${ownerColumn(table)}=eq.${userId}`);
    out[table] = JSON.stringify(rows(stable).map((row) => JSON.stringify(row)).sort());
  }
  return out;
}

describe('access matrix: nobody reaches another student\'s rows through the API', () => {
  let attacker: TestUser;
  let victim: TestUser;
  let demoId: string;
  let a: Seeded;
  let b: Seeded;
  let before: Record<string, string>;
  const tokens: Record<string, string | undefined> = {};
  const ACTORS = ['student', 'demo', 'nobody'] as const;

  beforeAll(async () => {
    attacker = await createTestUser('matrix-attacker');
    victim = await createTestUser('matrix-victim');
    const demo = await createAnonClient().auth.signInAnonymously();
    if (demo.error || !demo.data.user || !demo.data.session) throw new Error(`anonymous sign-in failed: ${demo.error?.message}`);
    demoId = demo.data.user.id;
    tokens.student = (await attacker.client.auth.getSession()).data.session!.access_token;
    tokens.demo = demo.data.session.access_token;
    tokens.nobody = undefined;
    a = await seed(attacker.id);
    b = await seed(victim.id);
    before = await snapshot(victim.id);
  }, 60_000);

  afterAll(async () => {
    for (const id of [attacker?.id, victim?.id, demoId]) if (id) await deleteTestUser(id);
  });

  it('covers every table and function the API exposes', async () => {
    const spec = (await admin('')).body as { paths: Record<string, unknown> };
    const paths = Object.keys(spec.paths).filter((p) => p !== '/');
    expect(paths.filter((p) => !p.startsWith('/rpc/')).map((p) => p.slice(1)).sort()).toEqual([...TABLES, ...SHARED_TABLES].sort());
    expect(paths.filter((p) => p.startsWith('/rpc/')).map((p) => p.slice(5)).sort()).toEqual([...STUDENT_FUNCTIONS, ...SERVICE_FUNCTIONS].sort());
  });

  it('the victim has a row in every table (otherwise the checks below prove nothing)', () => {
    for (const table of TABLES) expect(before[table], table).not.toBe('[]');
  });

  describe.each(ACTORS)('as %s', (actor) => {
    it.each(TABLES)('%s: cannot read the victim\'s rows, by filter or by listing everything', async (table) => {
      const filtered = await rest(`${table}?${ownerColumn(table)}=eq.${victim.id}`, { token: tokens[actor] });
      expect(untouched(filtered), JSON.stringify(filtered)).toBe(true);
      const all = await rest(`${table}?select=*`, { token: tokens[actor] });
      const leaked = rows(all).filter((row) => ((row as Record<string, unknown>)[ownerColumn(table)]) === victim.id);
      expect(leaked).toEqual([]);
    });

    it.each(TABLES)('%s: cannot update or delete the victim\'s rows', async (table) => {
      const target = `${table}?${ownerColumn(table)}=eq.${victim.id}`;
      const update = await rest(target, { method: 'PATCH', token: tokens[actor], body: UPDATABLE[table] ?? { user_id: attacker.id } });
      expect(untouched(update), JSON.stringify(update)).toBe(true);
      const del = await rest(target, { method: 'DELETE', token: tokens[actor] });
      expect(untouched(del), JSON.stringify(del)).toBe(true);
    });

    it('cannot call any function with the victim\'s identifiers, or any function that is not a student\'s', async () => {
      const calls: [string, Record<string, unknown>][] = [
        ['put_source_secret', { p_source_id: b.sourceId, p_ciphertext: 'eA==', p_iv: 'eA==', p_auth_tag: 'eA==', p_key_version: 1 }],
        ['create_manual_item', { p_course_id: b.courseId, p_kind: 'task', p_title: 'x', p_due_at: '2027-01-01T00:00:00Z', p_client_request_id: null }],
        ['update_manual_item', { p_id: b.assignmentId, p_course_id: a.courseId, p_kind: 'task', p_title: 'taken', p_due_at: '2027-01-01T00:00:00Z' }],
        ['update_manual_item', { p_id: a.assignmentId, p_course_id: b.courseId, p_kind: 'task', p_title: 'x', p_due_at: '2027-01-01T00:00:00Z' }],
        ['delete_manual_item', { p_id: b.assignmentId }],
        ['confirm_course_separate', { p_course_id: b.courseId }],
        ['merge_courses', { p_from: b.courseId, p_into: a.courseId }],
        ['merge_courses', { p_from: a.courseId, p_into: b.courseId }],
        ['claim_source_sync', { p_source_id: b.sourceId }],
        ['apply_moodle_sync', { p_source_id: b.sourceId, p_items: [], p_skipped: 0 }],
        ['apply_yedion_sync', { p_source_id: b.sourceId, p_payload: {}, p_skipped: 0 }],
        ['log_activity', { p_user_id: victim.id, p_course_id: b.courseId, p_kind: 'note_added', p_title: 'forged', p_details: {} }],
        // The course matching functions run for the sync only: a student cannot merge someone's courses.
        ['auto_match_courses', { p_source_id: b.sourceId }],
        ['auto_match_user_courses', { p_user: victim.id }],
        ['merge_courses_for', { p_user: victim.id, p_from: b.courseId, p_into: b.courseId }],
        ['due_sources', { p_moodle_cutoff: '2100-01-01T00:00:00Z', p_yedion_cutoff: '2100-01-01T00:00:00Z', p_limit: 20 }],
        ['course_palette', {}],
        ['demo_accounts_full', {}],
        ['admin_stats', {}],
        ['admin_users', {}],
      ];
      for (const [fn, body] of calls) {
        const r = await rest(`rpc/${fn}`, { method: 'POST', token: tokens[actor], body });
        expect(r.status, `${fn} ${JSON.stringify(r.body)}`).toBeGreaterThanOrEqual(400);
      }
    });
  });

  it.each(SHARED_TABLES)('%s: no actor can read, change or delete it', async (table) => {
    await admin(table, { method: 'POST', body: { day: '2026-12-01', entries: 1 } });
    for (const actor of ACTORS) {
      const read = await rest(`${table}?select=*`, { token: tokens[actor] });
      expect(untouched(read), JSON.stringify(read)).toBe(true);
      const update = await rest(`${table}?day=eq.2026-12-01`, { method: 'PATCH', token: tokens[actor], body: { entries: 99 } });
      expect(untouched(update), JSON.stringify(update)).toBe(true);
      const del = await rest(`${table}?day=eq.2026-12-01`, { method: 'DELETE', token: tokens[actor] });
      expect(untouched(del), JSON.stringify(del)).toBe(true);
    }
    expect(rows(await admin(`${table}?day=eq.2026-12-01`))).toEqual([{ day: '2026-12-01', entries: 1 }]);
    await admin(`${table}?day=eq.2026-12-01`, { method: 'DELETE' });
  });

  it('a student cannot mark or unmark the victim\'s study time, or plan a make-up for it', async () => {
    // The seeded study time is of 2026-12-11: long started.
    const [theirs] = rows(await admin(`study_allocations?user_id=eq.${victim.id}&select=id`)) as { id: string }[];
    for (const actor of ACTORS) {
      const mark = await rest('rpc/mark_allocation', { method: 'POST', token: tokens[actor], body: { p_id: theirs.id, p_outcome: 'done' } });
      const unmark = await rest('rpc/unmark_allocation', { method: 'POST', token: tokens[actor], body: { p_id: theirs.id } });
      expect([mark.status, unmark.status].every((status) => status >= 400), `${actor}: ${mark.status} ${unmark.status}`).toBe(true);
    }
    const makeup = await rest('study_allocations', { method: 'POST', token: tokens.student, body: { course_id: a.courseId, day: '2027-06-01', duration_minutes: 30, makeup_of: theirs.id } });
    expect(makeup.status).toBeGreaterThanOrEqual(400);
    expect(await snapshot(victim.id)).toEqual(before);
  });

  it('a student cannot insert into the victim\'s account, or hang a row of their own on the victim\'s rows', async () => {
    const inserts: [string, Record<string, unknown>][] = [
      ['notes', { user_id: victim.id, course_id: b.courseId, body: 'x' }],
      ['notes', { course_id: b.courseId, body: 'x' }],
      ['practice_sheets', { course_id: b.courseId, label: 'x' }],
      ['study_allocations', { course_id: b.courseId, day: '2026-12-11', duration_minutes: 30 }],
      ['study_allocations', { assignment_id: b.assignmentId, day: '2026-12-11', duration_minutes: 30 }],
      ['study_allocations', { practice_sheet_id: b.sheetId, day: '2026-12-11', duration_minutes: 30 }],
      ['unavailable_exceptions', { block_id: b.blockId, original_date: '2026-12-17', cancelled: true }],
      ['session_hides', { course_id: b.courseId, session_type: 'lecture', weekday: 2, start_time: '10:00' }],
      ['calendar_sources', { user_id: victim.id, kind: 'yedion', url_host: 'info.braude.ac.il' }],
      ['push_subscriptions', { user_id: victim.id, endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'k', auth: 's' }],
      ['reminder_states', { user_id: victim.id, reminder_key: 'z' }],
      // Tables the student never inserts into directly, even for themselves.
      ['assignments', { course_id: a.courseId, source: 'manual', kind: 'task', title: 'x', due_at: '2027-01-01T00:00:00Z' }],
      ['courses', { name: 'x', color: '#000000' }],
      ['terms', { label: 'x', starts_on: '2026-01-01', ends_on: '2026-02-01' }],
      ['activity_log', { course_id: a.courseId, kind: 'note_added', actor: 'sync' }],
      ['sync_runs', { source_id: a.sourceId, outcome: 'success' }],
      ['profiles', { id: attacker.id }],
      ['daily_visits', { user_id: victim.id, day: '2026-12-11' }],
      ['daily_visits', { day: '2026-12-11' }],
      ['demo_daily', { day: '2026-12-11', entries: 99 }],
    ];
    for (const [table, body] of inserts) {
      const r = await rest(table, { method: 'POST', token: tokens.student, body });
      expect(r.status, `${table} ${JSON.stringify(body)} -> ${JSON.stringify(r.body)}`).toBeGreaterThanOrEqual(400);
    }
  });

  it('a student cannot set columns on their own rows that the app never lets them set', async () => {
    const patches: [string, Record<string, unknown>][] = [
      [`assignments?id=eq.${a.assignmentId}`, { user_id: victim.id }],
      [`assignments?id=eq.${a.assignmentId}`, { course_id: b.courseId }],
      [`assignments?id=eq.${a.assignmentId}`, { source: 'moodle' }],
      [`assignments?id=eq.${a.assignmentId}`, { title: 'x' }],
      [`assignments?id=eq.${a.assignmentId}`, { moodle_url: 'https://moodle27.braude.ac.il/x' }],
      [`assignments?id=eq.${a.assignmentId}`, { status: 'admin' }],
      [`courses?id=eq.${a.courseId}`, { name: 'x' }],
      [`courses?id=eq.${a.courseId}`, { user_id: victim.id }],
      [`courses?id=eq.${a.courseId}`, { color: '#000000' }],
      [`courses?id=eq.${a.courseId}`, { archived_at: '2026-01-01T00:00:00Z' }],
      [`courses?id=eq.${a.courseId}`, { moodle_url: 'javascript:alert(1)' }],
      [`courses?id=eq.${a.courseId}`, { moodle_url: 'https://evil.example/' }],
      [`courses?id=eq.${a.courseId}`, { moodle_url: 'https://moodle27.braude.ac.il@evil.example/' }],
      [`courses?id=eq.${a.courseId}`, { moodle_url: 'https://moodle27.braude.ac.il.evil.example/' }],
      [`courses?id=eq.${a.courseId}`, { moodle_url: 'https://moodle27.braude.ac.il/\njavascript:alert(1)' }],
      [`notes?id=eq.${a.noteId}`, { course_id: b.courseId }],
      [`notes?id=eq.${a.noteId}`, { user_id: victim.id }],
      [`practice_sheets?id=eq.${a.sheetId}`, { course_id: b.courseId }],
      [`calendar_sources?id=eq.${a.sourceId}`, { url_host: 'evil.example' }],
      [`calendar_sources?id=eq.${a.sourceId}`, { consecutive_failures: 0 }],
      [`calendar_sources?id=eq.${a.sourceId}`, { status: 'admin' }],
      [`profiles?id=eq.${attacker.id}`, { email: 'x@example.test' }],
    ];
    for (const [path, body] of patches) {
      const r = await rest(path, { method: 'PATCH', token: tokens.student, body });
      expect(r.status, `${path} ${JSON.stringify(body)} -> ${JSON.stringify(r.body)}`).toBeGreaterThanOrEqual(400);
    }
  });

  it('only the public schema is reachable', async () => {
    for (const schema of ['auth', 'vault', 'net', 'cron', 'storage', 'supabase_migrations']) {
      const res = await fetch(`${API}/rest/v1/users?select=*`, { headers: { apikey: PUBLISHABLE, authorization: `Bearer ${tokens.student}`, 'accept-profile': schema } });
      expect(res.status, schema).toBeGreaterThanOrEqual(400);
    }
  });

  // Last: everything above ran against the same victim.
  it('after all of it, every row of the victim is exactly as it was', async () => {
    const after = await snapshot(victim.id);
    for (const table of TABLES) expect(after[table], table).toBe(before[table]);
  });
});
