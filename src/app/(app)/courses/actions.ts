'use server';

import { revalidatePath } from 'next/cache';
import { normalizeMoodleUrl } from '@/ical/moodle';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LinkResult = { ok: true } | { ok: false; error: string };

/**
 * Saves (or clears, with an empty value) the student's link to a course in Moodle. Only
 * https://moodle27.braude.ac.il links are accepted; the database checks the same rule.
 */
export async function setCourseMoodleUrl(courseId: string, value: string): Promise<LinkResult> {
  const claims = await requireUser();
  if (typeof courseId !== 'string' || !UUID.test(courseId)) return { ok: false, error: 'לא הצלחנו לשמור. נסה שוב.' };
  const raw = typeof value === 'string' ? value.trim() : '';
  const url = raw === '' ? null : normalizeMoodleUrl(raw);
  if (raw !== '' && url === null) return { ok: false, error: 'זה לא קישור ל־Moodle של בראודה. העתק את הכתובת מדף הקורס במודל.' };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('courses').update({ moodle_url: url }).eq('id', courseId).select('id');
  if (error || !data?.length) {
    logEvent('course.link', { userId: claims.sub, status: 'error', code: error?.code ?? 'not_found' });
    return { ok: false, error: 'לא הצלחנו לשמור. נסה שוב.' };
  }
  revalidatePath(`/courses/${courseId}`);
  revalidatePath('/courses');
  revalidatePath('/');
  return { ok: true };
}
