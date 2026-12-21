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

/** Practice sheets that were done (a sheet is a record of practice, done when it is entered). */
async function sheets(userId: string, courseId: string, done: number) {
  const rows = Array.from({ length: done }, (_, i) => ({
    user_id: userId,
    course_id: courseId,
    label: `דף ${i + 1}`,
    sort: i,
    done_at: new Date().toISOString(),
  }));
  if (rows.length === 0) return;
  const r = await admin().from('practice_sheets').insert(rows);
  if (r.error) throw new Error(`seed sheets: ${r.error.message}`);
}

/**
 * Scenario 10: the student's first course has 1 sheet done, the second 3, the rest
 * none. Returns the two course names. (Seed a Moodle source first; it creates the courses.)
 */
export async function seedPracticeTotals(userId: string): Promise<{ a: string; b: string; empty: string }> {
  const c = await admin().from('courses').select('id, name').eq('user_id', userId).order('name').limit(3);
  if (c.error || !c.data || c.data.length < 3) throw new Error('seed totals: need three courses');
  await sheets(userId, c.data[0].id, 1);
  await sheets(userId, c.data[1].id, 3);
  return { a: c.data[0].name, b: c.data[1].name, empty: c.data[2].name };
}

/** Scenario 12: the first course has three sheets done and a moed A in five days (Jerusalem). */
export async function seedExamReadiness(userId: string): Promise<{ course: string; courseId: string }> {
  const c = await admin().from('courses').select('id, name').eq('user_id', userId).order('name').limit(1).single();
  if (c.error || !c.data) throw new Error('seed readiness: no course');
  await sheets(userId, c.data.id, 3);
  const day = addDays(jerusalemDay(new Date()), 5);
  const e = await admin()
    .from('exams')
    .insert({ user_id: userId, course_id: c.data.id, source: 'manual', kind: 'moed_a', moed: 1, starts_at: slotInstant(day, '09:00').toISOString() });
  if (e.error) throw new Error(`seed readiness exam: ${e.error.message}`);
  return { course: c.data.name, courseId: c.data.id };
}
