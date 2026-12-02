import 'server-only';
import { activeReminders, type Reminder, type ReminderInput } from '@/domain/reminders';
import { isStale } from '@/lib/sync/freshness';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

/** The student's RLS client, or the delivery job's admin client with an explicit userId. */
type Client = SupabaseClient<Database>;

export type ReminderView = Reminder & { stale: boolean };

/** Everything the reminders need, read through whichever client is given (RLS for the student). */
export async function loadReminderInput(supabase: Client, userId?: string): Promise<ReminderInput | null> {
  const own = <T extends { eq: (c: string, v: string) => T }>(q: T) => (userId ? q.eq('user_id', userId) : q);
  const [courses, items, sheets, states, settings] = await Promise.all([
    own(supabase.from('courses').select('id, name')),
    own(
      supabase
        .from('assignments')
        .select('id, course_id, title, kind, due_at, status, pre_connection, missing_since, source, is_manual_date, removed_at, target_date')
        .is('removed_at', null)
        .in('status', ['not_started', 'in_progress']),
    ),
    own(supabase.from('practice_sheets').select('id, course_id, label, done_at, target_date').is('done_at', null)),
    own(supabase.from('reminder_states').select('reminder_key, snoozed_until, snooze_count')),
    own(supabase.from('reminder_settings').select('reminder_type, enabled')),
  ]);
  if (courses.error || items.error || sheets.error || states.error || settings.error) return null;
  return { courses: courses.data, items: items.data, sheets: sheets.data, states: states.data, settings: settings.data };
}

/** The student's active reminders now, each flagged when it depends on a stale Moodle sync. */
export async function loadReminders(supabase: Client): Promise<ReminderView[] | null> {
  const now = Date.now();
  const [input, moodle] = await Promise.all([
    loadReminderInput(supabase),
    supabase.from('calendar_sources').select('last_success_at, last_error_code').eq('kind', 'moodle').order('created_at').limit(1).maybeSingle(),
  ]);
  if (!input) return null;
  const stale = moodle.data ? isStale(moodle.data.last_success_at, moodle.data.last_error_code, now, 'moodle') : false;
  return activeReminders(input, now).map((r) => ({ ...r, stale: r.imported && stale }));
}
