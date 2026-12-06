import 'server-only';
import { weekDays } from '@/domain/calendar';
import { homeDoneSince, homeExamsFrom, type HomeInput } from '@/domain/home';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { loadCalendarInput } from '@/server/calendar/load-week';
import type { createSupabaseServerClient } from '@/server/supabase/server';

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Everything the home shows, read with the student's own client (RLS) at request time. Only
 * what the home needs: open items and this week's done ones, and exams from now on. A part
 * that fails to load says so; nothing here throws.
 */
export async function loadHomeInput(supabase: Client, { now, isDemo }: { now: number; isDemo: boolean }): Promise<HomeInput> {
  const doneSince = homeDoneSince(now);
  const today = jerusalemDay(new Date(now));
  const days = weekDays(today);

  const firstSource = (kind: 'moodle' | 'yedion') =>
    supabase
      .from('calendar_sources')
      .select('last_success_at, last_error_code, created_at')
      .eq('kind', kind)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

  const [moodle, yedion, courses, items, exams, terms, sheets, plan, profile] = await Promise.all([
    firstSource('moodle'),
    firstSource('yedion'),
    supabase.from('courses').select('id, name, code, color, moodle_url').is('archived_at', null).order('name'),
    supabase
      .from('assignments')
      .select(
        'id, course_id, title, kind, due_at, due_has_time, status, pre_connection, missing_since, source, is_manual_date, removed_at, moodle_url, first_seen_at, seen_at, previous_due_at, due_changed_at, topic',
      )
      .is('removed_at', null)
      .neq('kind', 'quiz_open')
      .or(`status.in.(not_started,in_progress),due_at.gte."${doneSince}",done_at.gte."${doneSince}"`)
      .order('due_at', { ascending: true }),
    // Every exam from now on (a handful per course), so a course's next exam is always known.
    supabase
      .from('exams')
      .select('id, course_id, kind, moed, starts_at, location')
      .gte('starts_at', homeExamsFrom(now))
      .order('starts_at', { ascending: true }),
    // Latest first, so overlapping terms resolve to the newest one, every time.
    supabase
      .from('terms')
      .select('label, starts_on, ends_on')
      .lte('starts_on', today)
      .gte('ends_on', today)
      .order('starts_on', { ascending: false }),
    supabase
      .from('practice_sheets')
      .select('id, course_id, label, topic, done_at, available_from, sort, created_at')
      .order('sort', { ascending: true })
      .order('created_at', { ascending: true }),
    // This week's plan, for "על מה אני עובד השבוע".
    loadCalendarInput(supabase, days[0], days[6]),
    // Whether the student has been through (or skipped) the first sign-in guide.
    supabase.from('profiles').select('welcome_seen_at').maybeSingle(),
  ]);

  return {
    isDemo,
    welcome: profile.error || profile.data === null ? 'unknown' : profile.data.welcome_seen_at === null ? 'pending' : 'seen',
    moodle: { failed: Boolean(moodle.error), source: moodle.data ?? null },
    yedion: { failed: Boolean(yedion.error), connected: Boolean(yedion.data) },
    courses: { failed: Boolean(courses.error), rows: courses.data ?? [] },
    items: { failed: Boolean(items.error), rows: items.data ?? [] },
    sheets: sheets.data ?? [],
    exams: exams.data ?? [],
    terms: terms.data ?? [],
    plan,
  };
}
