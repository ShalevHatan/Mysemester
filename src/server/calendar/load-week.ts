import 'server-only';
import { addDays, slotInstant, weekDays } from '@/domain/calendar';
import type { CalendarInput } from '@/domain/calendar-view';
import type { createSupabaseServerClient } from '@/server/supabase/server';

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Everything the calendar needs between two Jerusalem days (inclusive), read with the student's
 * own client (RLS). Blocks, exceptions, assignments, sheets and session removals are read whole: a block's series,
 * an allocation's target and a moved occurrence may all lie outside the range. Class sessions are read by whole
 * weeks: a meeting the student moved (within its week, see session_hides) may come from a day outside the range.
 * Make-ups of missed study time are read whole too.
 */
export async function loadCalendarInput(supabase: Client, from: string, to: string): Promise<{ input: CalendarInput; failed: boolean }> {
  const start = slotInstant(from, '00:00').toISOString();
  const end = slotInstant(addDays(to, 1), '00:00').toISOString();
  const weeksStart = slotInstant(weekDays(from)[0], '00:00').toISOString();
  const weeksEnd = slotInstant(addDays(weekDays(to)[6], 1), '00:00').toISOString();

  const [courses, sessions, exams, blocks, exceptions, allocations, assignments, sheets, hides, makeups] = await Promise.all([
    supabase.from('courses').select('id, name, color').is('archived_at', null).order('name'),
    supabase
      .from('class_sessions')
      .select('id, course_id, starts_at, ends_at, session_type, room, cancelled')
      .gte('starts_at', weeksStart)
      .lt('starts_at', weeksEnd),
    supabase.from('exams').select('id, course_id, kind, moed, starts_at, ends_at, location').gte('starts_at', start).lt('starts_at', end),
    supabase.from('unavailable_blocks').select('id, title, start_date, start_time, end_time, repeats_weekly, repeat_until'),
    supabase.from('unavailable_exceptions').select('block_id, original_date, cancelled, new_date, new_start_time, new_end_time'),
    supabase
      .from('study_allocations')
      .select('id, day, duration_minutes, start_time, course_id, assignment_id, practice_sheet_id, kind, note, outcome')
      .gte('day', from)
      .lte('day', to),
    supabase.from('assignments').select('id, course_id, title, kind, due_at, due_has_time, status, removed_at').is('removed_at', null),
    supabase.from('practice_sheets').select('id, course_id, label, done_at'),
    // Read whole: a removed series applies to every week.
    supabase.from('session_hides').select('id, course_id, session_type, weekday, start_time, on_date, new_date, new_start_time, new_end_time'),
    // Read whole and apart: the make-up of missed study time may lie outside the range, and the original says where it went.
    supabase.from('study_allocations').select('makeup_of, day, start_time').not('makeup_of', 'is', null),
  ]);

  const failed = [courses, sessions, exams, blocks, exceptions, allocations, assignments, sheets, hides, makeups].some((r) => r.error);
  return {
    failed,
    input: {
      courses: courses.data ?? [],
      sessions: sessions.data ?? [],
      exams: exams.data ?? [],
      blocks: blocks.data ?? [],
      exceptions: exceptions.data ?? [],
      allocations: allocations.data ?? [],
      assignments: assignments.data ?? [],
      sheets: sheets.data ?? [],
      sessionHides: hides.data ?? [],
      makeups: makeups.data ?? [],
    },
  };
}
