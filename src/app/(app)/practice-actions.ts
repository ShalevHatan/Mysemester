'use server';

import { revalidatePath } from 'next/cache';
import { cleanTopic } from '@/domain/manual-item';
import { isUuid } from '@/domain/uuid';
import { failure, refuse, studentWrite, type WriteResult } from '@/server/write/student-write';

/**
 * Records practice that was done: a name and an optional topic, in one of the student's courses
 * (RLS and the FK keep it to their own). The database stamps it as done now.
 */
export async function addSheet(courseId: string, label: string, clientRequestId: string, topic?: string | null): Promise<WriteResult> {
  return studentWrite({
    event: 'home.sheet',
    input: () => {
      const clean = typeof label === 'string' ? label.trim() : '';
      const cleanedTopic = cleanTopic(topic);
      if (!isUuid(courseId) || !isUuid(clientRequestId) || clean.length < 1 || clean.length > 120 || cleanedTopic === undefined) return refuse();
      return { courseId, clientRequestId, label: clean, topic: cleanedTopic };
    },
    write: async ({ supabase }, sheet) => {
      const res = await supabase.from('practice_sheets').insert({
        course_id: sheet.courseId,
        label: sheet.label,
        client_request_id: sheet.clientRequestId,
        ...(sheet.topic ? { topic: sheet.topic } : {}),
      });
      // A repeated request (same client_request_id) already saved the sheet.
      return failure(res, { repeatOk: true }) ? 'add' : null;
    },
    refresh: () => revalidatePath('/'),
  });
}

/** Deletes a practice record. */
export async function deleteSheet(id: string): Promise<WriteResult> {
  return studentWrite({
    event: 'home.sheet',
    input: () => (isUuid(id) ? id : refuse()),
    write: async ({ supabase }, sheetId) => (failure(await supabase.from('practice_sheets').delete().eq('id', sheetId)) ? 'delete' : null),
    refresh: () => revalidatePath('/'),
  });
}
