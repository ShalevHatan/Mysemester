// No Vitest imports on purpose: Playwright specs load this file too.
import { createClient } from '@supabase/supabase-js';
import { addDays, slotInstant } from '@/domain/calendar';
import { jerusalemDay } from '@/domain/jerusalem-day';
import type { Database } from '@/lib/supabase/database.types';

/** A client with the secret key: it bypasses row security, to seed rows and read them back. */
function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Missing test env. Run: npm run db:test:start && npm run db:test:env');
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * Three semesters of data for the performance measurement (design §12, stage 11): 3 terms,
 * 6 courses each, 14 items and 10 sheets per course, exams, a week of planned study and notes.
 */
export async function seedThreeSemesters(userId: string): Promise<void> {
  const db = admin();
  const today = jerusalemDay(new Date());
  for (let t = 0; t < 3; t++) {
    const start = addDays(today, -150 * (2 - t) - 60);
    const term = await db
      .from('terms')
      .insert({ user_id: userId, label: `סמסטר ${['א', 'ב', 'ג'][t]} ${2025 + t}`, starts_on: start, ends_on: addDays(start, 120) })
      .select('id')
      .single();
    if (term.error) throw new Error(term.error.message);
    for (let c = 0; c < 6; c++) {
      const course = await db
        .from('courses')
        .insert({ user_id: userId, name: `קורס ${t + 1}-${c + 1}`, code: `9${t}${c}00`, color: '#2563eb', term_id: term.data.id })
        .select('id')
        .single();
      if (course.error) throw new Error(course.error.message);
      const items = Array.from({ length: 14 }, (_, i) => ({
        user_id: userId,
        course_id: course.data.id,
        source: 'moodle',
        source_uid: `perf-${userId}-${t}-${c}-${i}`,
        kind: i % 4 === 0 ? 'quiz_close' : 'assignment',
        title: `מטלה ${i + 1}`,
        due_at: slotInstant(addDays(start, i * 8), '23:59').toISOString(),
        status: t < 2 || i < 6 ? 'done' : 'not_started',
      }));
      const r = await db.from('assignments').insert(items);
      if (r.error) throw new Error(r.error.message);
      const sheets = Array.from({ length: 10 }, (_, i) => ({ user_id: userId, course_id: course.data.id, label: `דף ${i + 1}`, sort: i, done_at: t < 2 || i < 4 ? new Date().toISOString() : null }));
      const s = await db.from('practice_sheets').insert(sheets);
      if (s.error) throw new Error(s.error.message);
      const e = await db.from('exams').insert({ user_id: userId, course_id: course.data.id, source: 'manual', kind: 'moed_a', moed: 1, starts_at: slotInstant(addDays(start, 130), '09:00').toISOString() });
      if (e.error) throw new Error(e.error.message);
      await db.from('notes').insert({ user_id: userId, course_id: course.data.id, body: 'הערה לבדיקת ביצועים' });
      await db.from('study_allocations').insert({ user_id: userId, course_id: course.data.id, day: addDays(today, c % 7), duration_minutes: 60 });
    }
  }
}
