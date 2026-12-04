import 'server-only';
import type { SummaryInput } from '@/domain/course-summary';
import type { createSupabaseServerClient } from '@/server/supabase/server';

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Courses with everything their summaries need, read with the student's own client (RLS). */
export async function loadCourseSummaryInput(
  supabase: Client,
  courseId?: string,
): Promise<{ input: SummaryInput; failed: boolean; now: number }> {
  // The request's time, read once here (not in render) so every summary uses the same instant.
  const now = Date.now();
  const byCourse = <T extends { eq: (c: string, v: string) => T }>(q: T, column = 'course_id') => (courseId ? q.eq(column, courseId) : q);
  const [courses, items, sheets, exams] = await Promise.all([
    byCourse(supabase.from('courses').select('id, name, code, color, moodle_url').is('archived_at', null).order('name'), 'id'),
    byCourse(
      supabase
        .from('assignments')
        .select('id, course_id, title, kind, due_at, due_has_time, status, pre_connection, missing_since, source, is_manual_date, removed_at, moodle_url, target_date')
        .is('removed_at', null)
        .order('due_at', { ascending: true }),
    ),
    byCourse(
      supabase
        .from('practice_sheets')
        .select('id, course_id, label, topic, done_at, available_from, sort, created_at, target_date')
        .order('sort', { ascending: true })
        .order('created_at', { ascending: true }),
    ),
    byCourse(supabase.from('exams').select('id, course_id, kind, moed, starts_at, location, registered, missing_since').order('starts_at', { ascending: true })),
  ]);
  return {
    now,
    failed: Boolean(courses.error || items.error || sheets.error || exams.error),
    input: { courses: courses.data ?? [], items: items.data ?? [], sheets: sheets.data ?? [], exams: exams.data ?? [] },
  };
}
