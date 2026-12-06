'use server';

import { revalidatePath } from 'next/cache';
import { isUuid } from '@/domain/uuid';
import { normalizeMoodleUrl } from '@/ical/moodle';
import { failure, refuse, studentWrite, type WriteResult } from '@/server/write/student-write';

export type LinkResult = WriteResult<{ error: string }>;
const FAILED = 'לא הצלחנו לשמור. נסה שוב.';

/**
 * Saves (or clears, with an empty value) the student's link to a course in Moodle. Only
 * https://moodle27.braude.ac.il links are accepted; the database checks the same rule.
 */
export async function setCourseMoodleUrl(courseId: string, value: string): Promise<LinkResult> {
  return studentWrite({
    event: 'course.link',
    input: () => {
      if (!isUuid(courseId)) return refuse({ error: FAILED });
      const raw = typeof value === 'string' ? value.trim() : '';
      const url = raw === '' ? null : normalizeMoodleUrl(raw);
      if (raw !== '' && url === null) return refuse({ error: 'זה לא קישור ל־Moodle של בראודה. העתק את הכתובת מדף הקורס במודל.' });
      return { courseId, url };
    },
    write: async ({ supabase }, link) =>
      failure(await supabase.from('courses').update({ moodle_url: link.url }).eq('id', link.courseId).select('id'), { rowRequired: true, dbCode: true }),
    refresh: (link) => {
      revalidatePath(`/courses/${link.courseId}`);
      revalidatePath('/courses');
      revalidatePath('/');
    },
    failed: { error: FAILED },
  });
}
