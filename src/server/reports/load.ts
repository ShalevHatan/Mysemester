import 'server-only';
import { courseReport, type CourseReport } from '@/domain/reports';
import type { createSupabaseServerClient } from '@/server/supabase/server';

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type ReportData = {
  /** When the report was made (the request's time). */
  generatedAt: string;
  reports: CourseReport[];
  terms: { id: string; label: string }[];
  /** The last successful sync per source, shown on every report (product spec §6). */
  sources: { kind: string; lastSuccessAt: string | null }[];
};

/**
 * Reports for the student's courses, read with their own client (RLS): only their data. `termId`
 * narrows to one semester ("none" = courses with no semester); `courseId` to one course.
 */
export async function loadReports(supabase: Client, opts: { termId?: string; courseId?: string } = {}): Promise<ReportData | null> {
  const now = Date.now();
  let courses = supabase.from('courses').select('id, name, code, term_id').is('archived_at', null).order('name');
  if (opts.courseId) courses = courses.eq('id', opts.courseId);
  else if (opts.termId === 'none') courses = courses.is('term_id', null);
  else if (opts.termId) courses = courses.eq('term_id', opts.termId);

  const [c, items, sheets, exams, allocations, terms, sources] = await Promise.all([
    courses,
    supabase
      .from('assignments')
      .select('id, course_id, title, kind, due_at, due_has_time, status, pre_connection, missing_since, source, is_manual_date, removed_at')
      .is('removed_at', null),
    supabase.from('practice_sheets').select('id, course_id, label, topic, done_at'),
    supabase.from('exams').select('course_id, kind, moed, starts_at'),
    supabase.from('study_allocations').select('duration_minutes, course_id, assignment_id, practice_sheet_id'),
    supabase.from('terms').select('id, label, starts_on').order('starts_on', { ascending: false }),
    supabase.from('calendar_sources').select('kind, last_success_at').order('created_at'),
  ]);
  if (c.error || items.error || sheets.error || exams.error || allocations.error || terms.error || sources.error) return null;

  // An allocation counts for the course of its target.
  const itemCourse = new Map(items.data.map((i) => [i.id, i.course_id]));
  const sheetCourse = new Map(sheets.data.map((s) => [s.id, s.course_id]));
  const allocCourse = (a: (typeof allocations.data)[number]) =>
    a.course_id ?? (a.assignment_id ? itemCourse.get(a.assignment_id) : a.practice_sheet_id ? sheetCourse.get(a.practice_sheet_id) : undefined);

  const reports = c.data.map((course) =>
    courseReport(
      {
        course,
        items: items.data.filter((i) => i.course_id === course.id),
        sheets: sheets.data.filter((s) => s.course_id === course.id),
        exams: exams.data.filter((e) => e.course_id === course.id),
        allocations: allocations.data.filter((a) => allocCourse(a) === course.id),
      },
      now,
    ),
  );
  return {
    generatedAt: new Date(now).toISOString(),
    reports,
    terms: terms.data.map((t) => ({ id: t.id, label: t.label })),
    sources: sources.data.map((s) => ({ kind: s.kind, lastSuccessAt: s.last_success_at })),
  };
}
