import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SYNC_EVERY_MS, type SourceKind } from '@/domain/source-health';
import type { Database } from '@/lib/supabase/database.types';

/** The most sources one scheduled run takes. */
export const CRON_BATCH = 20;

/**
 * Sources the scheduled sync should try now: never tried, or last tried over 3 hours
 * (Moodle) or 6 hours (Yedion) before `now`; never disabled ones, and none of an account
 * nobody opened in 60 days (public.due_sources). One list across both kinds, oldest attempt
 * first, at most 20. A never-tried source comes after the waiting ones: connecting already
 * syncs it once, and a row made straight through the API must not jump the queue.
 */
export async function selectDueSources(db: SupabaseClient<Database>, now: Date): Promise<string[]> {
  // A source is due again one round of its kind's pace after the last attempt.
  const cutoff = (kind: SourceKind) => new Date(now.getTime() - SYNC_EVERY_MS[kind]).toISOString();
  const { data, error } = await db.rpc('due_sources', {
    p_moodle_cutoff: cutoff('moodle'),
    p_yedion_cutoff: cutoff('yedion'),
    p_limit: CRON_BATCH,
  });
  if (error) throw error;
  return data;
}
