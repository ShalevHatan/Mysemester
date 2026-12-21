'use server';

import { revalidatePath } from 'next/cache';
import { parseManualItem, type ManualItem, type ManualItemErrors, type ManualItemInput } from '@/domain/manual-item';
import { isUuid } from '@/domain/uuid';
import { failure, refuse, studentWrite, type WriteResult } from '@/server/write/student-write';

/** A failure may carry the form's errors per field. */
type ManualFailure = { errors?: ManualItemErrors };
export type ManualResult = WriteResult<ManualFailure>;
const FAILED: ManualFailure = {};

/** The item's fields as the RPCs take them. */
const fields = ({ kind, title, courseId, dueAt, dueHasTime, topic }: ManualItem) => ({
  p_course_id: courseId,
  p_kind: kind,
  p_title: title,
  p_due_at: dueAt,
  p_due_has_time: dueHasTime,
  ...(topic ? { p_topic: topic } : {}),
});

/** Adds an assignment or a quiz with a manual due date (the RPC checks the course is the student's own). */
export async function createManualItem(input: ManualItemInput, clientRequestId: string): Promise<ManualResult> {
  return studentWrite({
    event: 'home.manual',
    input: () => {
      const parsed = parseManualItem(input);
      if (!parsed.ok) return refuse({ errors: parsed.errors });
      if (!isUuid(clientRequestId)) return refuse({}, 'create:request_id');
      return { item: parsed.value, clientRequestId };
    },
    write: async ({ supabase }, { item, clientRequestId: requestId }) =>
      failure(await supabase.rpc('create_manual_item', { ...fields(item), p_client_request_id: requestId })) ? 'create:db' : null,
    refresh: () => revalidatePath('/'),
    failed: FAILED,
  });
}

/** Edits one of the student's manual items (synced items keep their Moodle date). */
export async function updateManualItem(id: string, input: ManualItemInput): Promise<ManualResult> {
  return studentWrite({
    event: 'home.manual',
    input: () => {
      if (!isUuid(id)) return refuse({}, 'update:id');
      const parsed = parseManualItem(input);
      if (!parsed.ok) return refuse({ errors: parsed.errors });
      return { id, item: parsed.value };
    },
    write: async ({ supabase }, { id: itemId, item }) =>
      failure(await supabase.rpc('update_manual_item', { p_id: itemId, ...fields(item) })) ? 'update:db' : null,
    refresh: () => revalidatePath('/'),
    failed: FAILED,
  });
}

/** Deletes an item the student added by hand. */
export async function deleteManualItem(id: string): Promise<ManualResult> {
  return studentWrite({
    event: 'home.manual',
    input: () => (isUuid(id) ? id : refuse({}, 'delete:id')),
    write: async ({ supabase }, itemId) => (failure(await supabase.rpc('delete_manual_item', { p_id: itemId })) ? 'delete:db' : null),
    refresh: () => revalidatePath('/'),
    failed: FAILED,
  });
}
