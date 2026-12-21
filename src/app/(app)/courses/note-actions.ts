'use server';

import { revalidatePath } from 'next/cache';
import { isUuid } from '@/domain/uuid';
import { failure, refuse, studentWrite, type WriteResult } from '@/server/write/student-write';

const MAX_NOTE = 5000;

export type NoteResult = WriteResult<{ error: string }>;
const FAILED = 'לא הצלחנו לשמור. ההערה נשארה, נסה שוב.';
const EMPTY = 'ההערה ריקה.';

/** The note's text, trimmed; null when it is empty or longer than MAX_NOTE. */
function clean(body: unknown): string | null {
  const b = typeof body === 'string' ? body.trim() : '';
  return b.length >= 1 && b.length <= MAX_NOTE ? b : null;
}

/** The course's record and the activity page both list the notes. */
function refresh({ courseId }: { courseId: string }) {
  revalidatePath(`/courses/${courseId}`);
  revalidatePath('/activity');
}

/** Adds a note to a course. `clientRequestId` makes a request that is sent twice save once. */
export async function addNote(courseId: string, body: string, clientRequestId: string): Promise<NoteResult> {
  return studentWrite({
    event: 'note.write',
    input: () => {
      const text = clean(body);
      if (!text) return refuse({ error: EMPTY });
      if (!isUuid(courseId) || !isUuid(clientRequestId)) return refuse({ error: FAILED });
      return { courseId, clientRequestId, text };
    },
    write: async ({ supabase }, note) =>
      // A repeated request (same client_request_id) already saved it.
      failure(await supabase.from('notes').insert({ course_id: note.courseId, body: note.text, client_request_id: note.clientRequestId }), {
        repeatOk: true,
        dbCode: true,
      }),
    refresh,
    failed: { error: FAILED },
  });
}

/** Replaces a note's text; fails when the note is no longer there. */
export async function updateNote(id: string, courseId: string, body: string): Promise<NoteResult> {
  return studentWrite({
    event: 'note.write',
    input: () => {
      const text = clean(body);
      if (!text) return refuse({ error: EMPTY });
      if (!isUuid(id) || !isUuid(courseId)) return refuse({ error: FAILED });
      return { id, courseId, text };
    },
    write: async ({ supabase }, note) =>
      failure(await supabase.from('notes').update({ body: note.text }).eq('id', note.id).select('id'), { rowRequired: true, dbCode: true }),
    refresh,
    failed: { error: FAILED },
  });
}

/** Deletes a note. */
export async function deleteNote(id: string, courseId: string): Promise<NoteResult> {
  return studentWrite({
    event: 'note.write',
    input: () => (isUuid(id) && isUuid(courseId) ? { id, courseId } : refuse({ error: FAILED })),
    write: async ({ supabase }, note) => failure(await supabase.from('notes').delete().eq('id', note.id), { dbCode: true }),
    refresh,
    failed: { error: 'לא הצלחנו למחוק. נסה שוב.' },
  });
}
