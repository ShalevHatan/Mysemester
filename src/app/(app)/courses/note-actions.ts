'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
const MAX_NOTE = 5000;

export type NoteResult = { ok: true } | { ok: false; error: string };
const FAILED = 'לא הצלחנו לשמור. ההערה נשארה, נסה שוב.';

function clean(body: unknown): string | null {
  const b = typeof body === 'string' ? body.trim() : '';
  return b.length >= 1 && b.length <= MAX_NOTE ? b : null;
}

function done(courseId: string): NoteResult {
  revalidatePath(`/courses/${courseId}`);
  revalidatePath('/activity');
  return { ok: true };
}

export async function addNote(courseId: string, body: string, clientRequestId: string): Promise<NoteResult> {
  const claims = await requireUser();
  const text = clean(body);
  if (!text) return { ok: false, error: 'ההערה ריקה.' };
  if (!isUuid(courseId) || !isUuid(clientRequestId)) return { ok: false, error: FAILED };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('notes').insert({ course_id: courseId, body: text, client_request_id: clientRequestId });
  // A repeated request (same client_request_id) already saved it.
  if (error && error.code !== '23505') {
    logEvent('note.write', { userId: claims.sub, status: 'error', code: error.code ?? 'db' });
    return { ok: false, error: FAILED };
  }
  return done(courseId);
}

export async function updateNote(id: string, courseId: string, body: string): Promise<NoteResult> {
  const claims = await requireUser();
  const text = clean(body);
  if (!text) return { ok: false, error: 'ההערה ריקה.' };
  if (!isUuid(id) || !isUuid(courseId)) return { ok: false, error: FAILED };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('notes').update({ body: text }).eq('id', id).select('id');
  if (error || !data?.length) {
    logEvent('note.write', { userId: claims.sub, status: 'error', code: error?.code ?? 'not_found' });
    return { ok: false, error: FAILED };
  }
  return done(courseId);
}

export async function deleteNote(id: string, courseId: string): Promise<NoteResult> {
  const claims = await requireUser();
  if (!isUuid(id) || !isUuid(courseId)) return { ok: false, error: FAILED };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('notes').delete().eq('id', id);
  if (error) {
    logEvent('note.write', { userId: claims.sub, status: 'error', code: error.code ?? 'db' });
    return { ok: false, error: 'לא הצלחנו למחוק. נסה שוב.' };
  }
  return done(courseId);
}
