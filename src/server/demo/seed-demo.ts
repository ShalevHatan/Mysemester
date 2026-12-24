import 'server-only';
import { addDays, slotInstant, weekDays } from '@/domain/calendar';
import { jerusalemDay } from '@/domain/jerusalem-day';
import type { Database } from '@/lib/supabase/database.types';
import { createAdminClient } from '@/server/supabase/admin';

/**
 * A private copy of made-up data for one anonymous demo visitor (design §9), dated relative to
 * today so the demo always shows a live week: overdue, today, this week, done, practice done, an
 * exam in five days, planned study time, a busy block and a note. No sources, no push.
 */
export async function seedDemo(userId: string, now: Date = new Date()): Promise<{ ok: boolean }> {
  const db = createAdminClient();
  const today = jerusalemDay(now);
  const at = (days: number, time: string) => slotInstant(addDays(today, days), time).toISOString();

  const courses = await db
    .from('courses')
    .insert([
      { user_id: userId, name: 'מבני נתונים ואלגוריתמים', code: '90001', color: '#2563eb' },
      { user_id: userId, name: 'מערכות הפעלה', code: '90002', color: '#b45309' },
      { user_id: userId, name: 'הנדסת תוכנה', code: '90003', color: '#047857' },
      { user_id: userId, name: 'הסתברות לתוכנה', code: '90004', color: '#7c3aed' },
    ])
    .select('id, code');
  if (courses.error || !courses.data) return { ok: false };
  const c = Object.fromEntries(courses.data.map((x) => [x.code, x.id])) as Record<string, string>;

  const item = (course: string, title: string, due: string, over: Record<string, unknown> = {}) => ({
    user_id: userId,
    course_id: c[course],
    source: 'moodle',
    source_uid: `demo-${userId}-${title}`,
    kind: 'assignment',
    title,
    due_at: due,
    status: 'not_started',
    ...over,
  });
  const items = await db.from('assignments').insert([
    item('90001', 'תרגיל בית 4: עצי AVL', at(-1, '23:59')),
    item('90001', 'תרגיל בית 5: גרפים', at(3, '23:59'), { status: 'in_progress' }),
    item('90002', 'מטלה 2: תזמון תהליכים', at(0, '23:59')),
    item('90002', 'בוחן 3', at(2, '18:00'), { kind: 'quiz_close' }),
    item('90003', 'אבן דרך 1: מסמך דרישות', at(5, '12:00')),
    item('90003', 'תרגיל 1: UML', at(-4, '23:59'), { status: 'done', done_at: at(-5, '20:00') }),
    item('90004', 'גיליון 6', at(9, '23:59')),
  ]);
  if (items.error) return { ok: false };

  const sheets = await db
    .from('practice_sheets')
    .insert([
      { user_id: userId, course_id: c['90002'], label: 'תרגול 1', topic: 'תהליכים וחוטים', sort: 1, done_at: at(-9, '10:00') },
      { user_id: userId, course_id: c['90002'], label: 'תרגול 2', topic: 'תזמון', sort: 2, done_at: at(-2, '18:00') },
      { user_id: userId, course_id: c['90001'], label: 'תרגול 3', topic: 'עצי חיפוש', sort: 1, done_at: at(-6, '10:00') },
      { user_id: userId, course_id: c['90001'], label: 'תרגול 4', topic: 'עצי AVL', sort: 2, done_at: at(-3, '10:00') },
    ])
    .select('id');
  if (sheets.error) return { ok: false };

  const exams = await db.from('exams').insert([
    { user_id: userId, course_id: c['90002'], source: 'manual', kind: 'moed_a', moed: 1, starts_at: at(5, '09:00'), location: 'אולם 2' },
    { user_id: userId, course_id: c['90001'], source: 'manual', kind: 'moed_a', moed: 1, starts_at: at(20, '13:00'), location: null },
  ]);
  if (exams.error) return { ok: false };

  const days = weekDays(today);
  const planned: Database['public']['Tables']['study_allocations']['Insert'][] = [
    { user_id: userId, course_id: c['90001'], day: today, duration_minutes: 90, start_time: '10:00' },
  ];
  planned.push({ user_id: userId, course_id: c['90002'], day: addDays(today, 1), duration_minutes: 60 });
  // Yesterday's study time, already marked "למדתי": the demo shows what a mark looks like (the admin client writes outcome directly).
  planned.push({ user_id: userId, course_id: c['90001'], day: addDays(today, -1), duration_minutes: 60, start_time: '17:00', outcome: 'done' });
  const allocations = await db.from('study_allocations').insert(planned);
  if (allocations.error) return { ok: false };

  const block = await db
    .from('unavailable_blocks')
    .insert({ user_id: userId, title: 'משמרת', start_date: days[0], start_time: '16:00', end_time: '20:00', repeats_weekly: true, repeat_until: addDays(today, 60) });
  if (block.error) return { ok: false };

  const note = await db.from('notes').insert({ user_id: userId, course_id: c['90002'], body: 'לחזור על סמפורים לפני הבוחן.' });
  if (note.error) return { ok: false };

  // The activity log marks whatever is written without a signed-in user as "from the sync". That
  // is right for the made-up Moodle items; the note and the practice are the student's own.
  const own = await db.from('activity_log').update({ actor: 'user' }).eq('user_id', userId).neq('kind', 'item_added');
  return { ok: !own.error };
}

/** How long a demo account lives. Short, because at most 5 exist at a time (migration 20261221000000_demo_cap). */
export const DEMO_LIFETIME_MS = 2 * 60 * 60 * 1000;

/** Whether the 5 demo places are taken. The database refuses a 6th account either way; this only picks the message. */
export async function demoIsFull(): Promise<boolean> {
  const { data } = await createAdminClient().rpc('demo_accounts_full');
  return data === true;
}

/** Deletes demo accounts (anonymous users) older than DEMO_LIFETIME_MS, through the account-deletion cascade. */
export async function cleanupDemoAccounts(now: Date = new Date()): Promise<{ deleted: number }> {
  const db = createAdminClient();
  const cutoff = now.getTime() - DEMO_LIFETIME_MS;
  // List first, delete after: deleting while paging shifts the pages and skips users.
  const old: string[] = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data) break;
    for (const u of data.users) {
      if (u.is_anonymous && Date.parse(u.created_at) < cutoff) old.push(u.id);
    }
    if (data.users.length < 200) break;
  }
  let deleted = 0;
  for (const id of old) {
    const r = await db.auth.admin.deleteUser(id);
    if (!r.error) deleted++;
  }
  return { deleted };
}
