'use server';

import { revalidatePath } from 'next/cache';
import { parseManualItem, type ManualItemErrors, type ManualItemInput } from '@/domain/manual-item';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

export type ManualResult = { ok: true } | { ok: false; errors?: ManualItemErrors };

function fail(userId: string, op: string, code: string): ManualResult {
  logEvent('home.manual', { userId, status: 'error', code: `${op}:${code}` });
  return { ok: false };
}

/** Adds an assignment or a quiz with a manual due date (the RPC checks the course is the student's own). */
export async function createManualItem(input: ManualItemInput, clientRequestId: string): Promise<ManualResult> {
  const claims = await requireUser();
  const parsed = parseManualItem(input);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  if (!isUuid(clientRequestId)) return fail(claims.sub, 'create', 'request_id');
  const supabase = await createSupabaseServerClient();
  const { kind, title, courseId, dueAt, dueHasTime, topic } = parsed.value;
  const { error } = await supabase.rpc('create_manual_item', {
    p_course_id: courseId,
    p_kind: kind,
    p_title: title,
    p_due_at: dueAt,
    p_due_has_time: dueHasTime,
    p_client_request_id: clientRequestId,
    ...(topic ? { p_topic: topic } : {}),
  });
  if (error) return fail(claims.sub, 'create', 'db');
  revalidatePath('/');
  return { ok: true };
}

/** Edits one of the student's manual items (synced items keep their Moodle date). */
export async function updateManualItem(id: string, input: ManualItemInput): Promise<ManualResult> {
  const claims = await requireUser();
  if (!isUuid(id)) return fail(claims.sub, 'update', 'id');
  const parsed = parseManualItem(input);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const supabase = await createSupabaseServerClient();
  const { kind, title, courseId, dueAt, dueHasTime, topic } = parsed.value;
  const { error } = await supabase.rpc('update_manual_item', {
    p_id: id,
    p_course_id: courseId,
    p_kind: kind,
    p_title: title,
    p_due_at: dueAt,
    p_due_has_time: dueHasTime,
    ...(topic ? { p_topic: topic } : {}),
  });
  if (error) return fail(claims.sub, 'update', 'db');
  revalidatePath('/');
  return { ok: true };
}

export async function deleteManualItem(id: string): Promise<ManualResult> {
  const claims = await requireUser();
  if (!isUuid(id)) return fail(claims.sub, 'delete', 'id');
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('delete_manual_item', { p_id: id });
  if (error) return fail(claims.sub, 'delete', 'db');
  revalidatePath('/');
  return { ok: true };
}
