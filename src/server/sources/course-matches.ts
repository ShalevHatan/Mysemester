import type { MatchOption, PendingCourse } from '@/components/sources/CourseMatchList';
import { wordsMatch } from '@/domain/course-name';
import type { createSupabaseServerClient } from '@/server/supabase/server';

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Courses whose Yedion name waits for the student, one row per course, and the coded courses to
 * join them to. A course no coded course could be (by wordsMatch) is `waiting`: not asked about,
 * it joins on its own when Moodle sends it.
 */
export async function loadCourseMatches(supabase: Supabase): Promise<{ pending: PendingCourse[]; waiting: PendingCourse[]; options: MatchOption[] }> {
  const { data: aliases } = await supabase
    .from('course_aliases')
    .select('course_id, raw_name')
    .eq('confirmed', false)
    .order('raw_name');
  const pending = new Map<string, PendingCourse>();
  for (const a of aliases ?? []) {
    if (!pending.has(a.course_id)) pending.set(a.course_id, { courseId: a.course_id, name: a.raw_name });
  }
  if (pending.size === 0) return { pending: [], waiting: [], options: [] };

  const { data: coded } = await supabase
    .from('courses')
    .select('id, name')
    .not('code', 'is', null)
    .is('archived_at', null)
    .order('name');
  const options = (coded ?? []).filter((c) => !pending.has(c.id));
  const all = [...pending.values()];
  const asked = (p: PendingCourse) => options.some((o) => wordsMatch(o.name, p.name));
  return { pending: all.filter(asked), waiting: all.filter((p) => !asked(p)), options };
}
