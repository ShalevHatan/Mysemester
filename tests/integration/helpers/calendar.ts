// No Vitest imports on purpose: Playwright specs load this file too.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { addDays, slotInstant, weekDays } from '@/domain/calendar';
import { jerusalemDay } from '@/domain/jerusalem-day';
import type { Database } from '@/lib/supabase/database.types';

/** A client with the secret key: it bypasses row security, to seed rows and read them back. */
function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Missing test env. Run: npm run db:test:start && npm run db:test:env');
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type SeededCalendar = {
  /** Sunday..Saturday of next week (Jerusalem): far enough that "today" never interferes. */
  days: string[];
  assignment: string;
  sheet: string;
  courseName: string;
};

/**
 * For a student with a Moodle source (seed it first): an open assignment due next Thursday at
 * 23:59 and a practice sheet that was done, both in their first course.
 */
export async function seedCalendar(userId: string, now: Date = new Date()): Promise<SeededCalendar> {
  const db = admin();
  const course = await db.from('courses').select('id, name').eq('user_id', userId).order('name').limit(1).single();
  if (course.error || !course.data) throw new Error(`seed calendar: no course (${course.error?.message})`);
  const days = weekDays(addDays(jerusalemDay(now), 7));
  const tag = randomUUID().slice(0, 6);
  const assignment = `תרגיל יומן ${tag}`;
  const sheet = `דף יומן ${tag}`;

  const a = await db.from('assignments').insert({
    user_id: userId,
    course_id: course.data.id,
    source: 'moodle',
    source_uid: `seed-cal-${randomUUID()}`,
    kind: 'assignment',
    title: assignment,
    due_at: slotInstant(days[4], '23:59').toISOString(),
    status: 'not_started',
    pre_connection: false,
    is_manual_date: false,
  });
  if (a.error) throw new Error(`seed calendar assignment: ${a.error.message}`);
  const s = await db.from('practice_sheets').insert({ user_id: userId, course_id: course.data.id, label: sheet });
  if (s.error) throw new Error(`seed calendar sheet: ${s.error.message}`);
  return { days, assignment, sheet, courseName: course.data.name };
}

/** An exam (moed A) in the student's first course, `daysAhead` days from today at 09:00, with a location. */
export async function seedExam(userId: string, daysAhead: number, location: string, now: Date = new Date()): Promise<{ startsAt: string }> {
  const db = admin();
  const course = await db.from('courses').select('id').eq('user_id', userId).order('name').limit(1).single();
  if (course.error || !course.data) throw new Error(`seed exam: no course (${course.error?.message})`);
  const startsAt = slotInstant(addDays(jerusalemDay(now), daysAhead), '09:00').toISOString();
  const e = await db
    .from('exams')
    .insert({ user_id: userId, course_id: course.data.id, source: 'manual', kind: 'moed_a', moed: 1, starts_at: startsAt, location });
  if (e.error) throw new Error(`seed exam: ${e.error.message}`);
  return { startsAt };
}

/**
 * A weekly lecture from the Yedion in the student's first course: Tuesday 10:00-12:00 of the
 * seeded week and of the week after it (two meetings of one series).
 */
export async function seedClassSeries(userId: string, days: string[]): Promise<void> {
  const db = admin();
  const course = await db.from('courses').select('id').eq('user_id', userId).order('name').limit(1).single();
  if (course.error || !course.data) throw new Error(`seed class series: no course (${course.error?.message})`);
  const src = await db
    .from('calendar_sources')
    .upsert({ user_id: userId, kind: 'yedion', url_host: 'info.braude.ac.il' }, { onConflict: 'user_id,kind,url_host' })
    .select('id')
    .single();
  if (src.error || !src.data) throw new Error(`seed class series source: ${src.error?.message}`);
  const s = await db.from('class_sessions').insert(
    [days[2], addDays(days[2], 7)].map((day) => ({
      user_id: userId,
      source_id: src.data.id,
      source_uid: `seed-class-${randomUUID()}`,
      course_id: course.data.id,
      starts_at: slotInstant(day, '10:00').toISOString(),
      ends_at: slotInstant(day, '12:00').toISOString(),
      session_type: 'lecture',
    })),
  );
  if (s.error) throw new Error(`seed class series: ${s.error.message}`);
}

/**
 * Study time for the marking tests, replacing whatever the student had planned. Chosen so that
 * what has started does not depend on the hour of the run: today at 00:00 ("סימון א") and today
 * with no hour ("סימון ב") have always started; today at 23:30 ("סימון ג") has not, for a browser
 * whose clock is set to midday; and tomorrow 09:00-10:00 ("תפוס מחר") is something to overlap.
 */
export async function seedStudyToday(userId: string, now: Date = new Date()): Promise<{ today: string; tomorrow: string; original: string }> {
  const db = admin();
  const course = await db.from('courses').select('id').eq('user_id', userId).order('name').limit(1).single();
  if (course.error || !course.data) throw new Error(`seed study: no course (${course.error?.message})`);
  const cleared = await db.from('study_allocations').delete().eq('user_id', userId);
  if (cleared.error) throw new Error(`seed study: ${cleared.error.message}`);
  const today = jerusalemDay(now);
  const tomorrow = addDays(today, 1);
  const row = { user_id: userId, course_id: course.data.id };
  const made = await db
    .from('study_allocations')
    .insert([
      { ...row, day: today, start_time: '00:00', duration_minutes: 60, note: 'סימון א' },
      { ...row, day: today, start_time: null, duration_minutes: 30, note: 'סימון ב' },
      { ...row, day: today, start_time: '23:30', duration_minutes: 15, note: 'סימון ג' },
      { ...row, day: tomorrow, start_time: '09:00', duration_minutes: 60, note: 'תפוס מחר' },
    ])
    .select('id, note');
  if (made.error || !made.data) throw new Error(`seed study: ${made.error?.message}`);
  return { today, tomorrow, original: made.data.find((r) => r.note === 'סימון א')!.id };
}

/** The make-ups the student has now, and a way to mark one behind the app's back. */
export async function makeups(userId: string): Promise<{ id: string; day: string; start_time: string | null }[]> {
  const r = await admin().from('study_allocations').select('id, day, start_time').eq('user_id', userId).not('makeup_of', 'is', null);
  if (r.error) throw new Error(`makeups: ${r.error.message}`);
  return r.data;
}
export async function setOutcome(id: string, outcome: 'done' | 'missed' | null): Promise<void> {
  const r = await admin().from('study_allocations').update({ outcome }).eq('id', id);
  if (r.error) throw new Error(`set outcome: ${r.error.message}`);
}
