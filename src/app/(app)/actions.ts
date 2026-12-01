'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['not_started', 'in_progress', 'done'] as const;
export type AssignmentStatus = (typeof STATUSES)[number];

/**
 * Sets an assignment's status (the only column the student may update; RLS keeps it to their
 * own rows). done_at follows from a trigger and is never written here.
 */
export async function setAssignmentStatus(id: string, status: AssignmentStatus): Promise<{ error: boolean }> {
  const claims = await requireUser();
  if (typeof id !== 'string' || !UUID.test(id)) return { error: true };
  if (!(STATUSES as readonly unknown[]).includes(status)) return { error: true };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('assignments').update({ status }).eq('id', id).select('id');
  if (error || !data || data.length === 0) {
    logEvent('home.status', { userId: claims.sub, status: 'error', code: error ? 'db' : 'not_found' });
    return { error: true };
  }
  revalidatePath('/');
  return { error: false };
}

/**
 * Marks items seen (they were shown with "חדש" or "המועד השתנה"); the next visit shows them
 * plainly. Best effort: a failure only means the tags show once more.
 */
export async function markSeen(ids: string[]): Promise<{ error: boolean }> {
  const claims = await requireUser();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200 || !ids.every((id) => typeof id === 'string' && UUID.test(id))) {
    return { error: true };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('assignments').update({ seen_at: new Date().toISOString() }).in('id', ids);
  if (error) {
    logEvent('home.seen', { userId: claims.sub, status: 'error', code: 'db' });
    return { error: true };
  }
  return { error: false };
}

/** Sets or clears an item's personal target day (YYYY-MM-DD, Jerusalem); separate from its due date. */
export async function setItemTarget(id: string, day: string | null): Promise<{ error: boolean }> {
  const claims = await requireUser();
  if (typeof id !== 'string' || !UUID.test(id) || (day !== null && !(typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)))) {
    return { error: true };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('assignments').update({ target_date: day }).eq('id', id).select('id');
  if (error || !data?.length) {
    logEvent('home.target', { userId: claims.sub, status: 'error', code: error ? 'db' : 'not_found' });
    return { error: true };
  }
  revalidatePath('/', 'layout');
  return { error: false };
}
