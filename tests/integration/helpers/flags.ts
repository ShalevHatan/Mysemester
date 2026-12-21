// No Vitest imports on purpose: Playwright specs load this file too.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

/** A client with the secret key: it bypasses row security, to seed rows and read them back. */
function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Missing test env. Run: npm run db:test:start && npm run db:test:env');
  return createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * Two synced items in the student's first course, as a later sync would leave them: one that
 * appeared an hour after Moodle was connected (never seen: "חדש"), and one whose due date the
 * sync moved after the student last saw it ("המועד השתנה").
 */
export async function seedFlaggedItems(userId: string, now: Date = new Date()): Promise<{ fresh: string; moved: string; movedFrom: string }> {
  const db = admin();
  const course = await db.from('courses').select('id').eq('user_id', userId).order('name').limit(1).single();
  const source = await db.from('calendar_sources').select('created_at').eq('user_id', userId).eq('kind', 'moodle').limit(1).single();
  if (course.error || source.error) throw new Error('seed flags: seed a Moodle source first');
  const tag = randomUUID().slice(0, 6);
  const hour = 60 * 60 * 1000;
  // Connected a day ago, as far as these rows are concerned.
  await db.from('calendar_sources').update({ created_at: new Date(now.getTime() - 24 * hour).toISOString() }).eq('user_id', userId).eq('kind', 'moodle');
  const movedFrom = new Date(now.getTime() + 2 * 24 * hour).toISOString(); // the sync moved it earlier
  const rows = [
    {
      user_id: userId,
      course_id: course.data.id,
      source: 'moodle',
      source_uid: `seed-new-${randomUUID()}`,
      kind: 'assignment',
      title: `חדשה ${tag}`,
      // Overdue, so the home lists it whatever the weekday.
      due_at: new Date(now.getTime() - 0.5 * hour).toISOString(),
      first_seen_at: new Date(now.getTime() - hour).toISOString(),
      seen_at: null,
    },
    {
      user_id: userId,
      course_id: course.data.id,
      source: 'moodle',
      source_uid: `seed-moved-${randomUUID()}`,
      kind: 'assignment',
      title: `הוזזה ${tag}`,
      due_at: new Date(now.getTime() - 0.25 * hour).toISOString(),
      first_seen_at: new Date(now.getTime() - 20 * hour).toISOString(),
      seen_at: new Date(now.getTime() - 10 * hour).toISOString(),
      previous_due_at: movedFrom,
      due_changed_at: new Date(now.getTime() - 2 * hour).toISOString(),
    },
  ];
  const r = await db.from('assignments').insert(rows);
  if (r.error) throw new Error(`seed flags: ${r.error.message}`);
  return { fresh: rows[0].title, moved: rows[1].title, movedFrom };
}
