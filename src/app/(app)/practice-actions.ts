'use server';

import { revalidatePath } from 'next/cache';
import { cleanTopic } from '@/domain/manual-item';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

type Result = { error: boolean };

async function done(userId: string, op: string, error: unknown): Promise<Result> {
  if (error) {
    logEvent('home.sheet', { userId, status: 'error', code: op });
    return { error: true };
  }
  revalidatePath('/');
  return { error: false };
}

/** Adds a practice sheet, with an optional topic, to one of the student's courses (RLS and the FK keep it to their own). */
export async function addSheet(courseId: string, label: string, clientRequestId: string, topic?: string | null): Promise<Result> {
  const claims = await requireUser();
  const clean = typeof label === 'string' ? label.trim() : '';
  const cleanedTopic = cleanTopic(topic);
  if (!isUuid(courseId) || !isUuid(clientRequestId) || clean.length < 1 || clean.length > 120 || cleanedTopic === undefined) return { error: true };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from('practice_sheets')
    .insert({ course_id: courseId, label: clean, client_request_id: clientRequestId, ...(cleanedTopic ? { topic: cleanedTopic } : {}) });
  // A repeated request (same client_request_id) already saved the sheet.
  if (error?.code === '23505') return done(claims.sub, 'add', null);
  return done(claims.sub, 'add', error);
}

/** Marks a sheet closed (now) or open again. */
export async function toggleSheet(id: string, isDone: boolean): Promise<Result> {
  const claims = await requireUser();
  if (!isUuid(id) || typeof isDone !== 'boolean') return { error: true };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('practice_sheets')
    .update({ done_at: isDone ? new Date().toISOString() : null })
    .eq('id', id)
    .select('id');
  return done(claims.sub, 'toggle', error ?? (data?.length ? null : 'not_found'));
}

export async function deleteSheet(id: string): Promise<Result> {
  const claims = await requireUser();
  if (!isUuid(id)) return { error: true };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('practice_sheets').delete().eq('id', id);
  return done(claims.sub, 'delete', error);
}

/** Sets or clears a sheet's personal target day (YYYY-MM-DD, Jerusalem). */
export async function setSheetTarget(id: string, day: string | null): Promise<Result> {
  const claims = await requireUser();
  if (!isUuid(id) || (day !== null && !(typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)))) return { error: true };
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('practice_sheets').update({ target_date: day }).eq('id', id).select('id');
  return done(claims.sub, 'target', error ?? (data?.length ? null : 'not_found'));
}
