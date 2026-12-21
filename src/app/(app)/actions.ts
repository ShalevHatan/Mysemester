'use server';

import { revalidatePath } from 'next/cache';
import { isUuid } from '@/domain/uuid';
import { failure, refuse, studentWrite, type WriteResult } from '@/server/write/student-write';

const STATUSES = ['not_started', 'in_progress', 'done'] as const;
export type AssignmentStatus = (typeof STATUSES)[number];
/** Client input: only a status from the list passes. */
const isStatus = (v: unknown): v is AssignmentStatus => (STATUSES as readonly unknown[]).includes(v);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Sets an assignment's status (the only column the student may update; RLS keeps it to their
 * own rows). done_at follows from a trigger and is never written here.
 */
export async function setAssignmentStatus(id: string, status: AssignmentStatus): Promise<WriteResult> {
  return studentWrite({
    event: 'home.status',
    input: () => (isUuid(id) && isStatus(status) ? { id, status } : refuse()),
    write: async ({ supabase }, item) =>
      failure(await supabase.from('assignments').update({ status: item.status }).eq('id', item.id).select('id'), { rowRequired: true }),
    refresh: () => revalidatePath('/'),
  });
}

/**
 * Marks items seen (they were shown with "חדש" or "המועד השתנה"); the next visit shows them
 * plainly. Best effort: a failure only means the tags show once more.
 */
export async function markSeen(ids: string[]): Promise<WriteResult> {
  return studentWrite({
    event: 'home.seen',
    input: () => (Array.isArray(ids) && ids.length > 0 && ids.length <= 200 && ids.every((id) => isUuid(id)) ? ids : refuse()),
    write: async ({ supabase }, seen) => failure(await supabase.from('assignments').update({ seen_at: new Date().toISOString() }).in('id', seen)),
  });
}

/** Sets or clears an item's personal target day (YYYY-MM-DD, Jerusalem); separate from its due date. */
export async function setItemTarget(id: string, day: string | null): Promise<WriteResult> {
  return studentWrite({
    event: 'home.target',
    input: () => (isUuid(id) && (day === null || (typeof day === 'string' && DAY.test(day))) ? { id, day } : refuse()),
    write: async ({ supabase }, item) =>
      failure(await supabase.from('assignments').update({ target_date: item.day }).eq('id', item.id).select('id'), { rowRequired: true }),
    refresh: () => revalidatePath('/', 'layout'),
  });
}
