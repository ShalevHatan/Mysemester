import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SYNC_EVERY_MS, type SourceKind } from '@/domain/source-health';
import type { Database } from '@/lib/supabase/database.types';

export const CRON_BATCH = 20;

/**
 * Sources the scheduled sync should try now: never tried, or last tried over 3 hours
 * (Moodle) or 6 hours (Yedion) before `now`; never disabled ones. One list across
 * both kinds, oldest attempt first, at most 20. A never-tried source comes after the waiting ones:
 * connecting already syncs it once, and a row made straight through the API must not jump the queue.
 */
export async function selectDueSources(db: SupabaseClient<Database>, now: Date): Promise<string[]> {
  // A source is due again one round of its kind's pace after the last attempt.
  const due = (Object.keys(SYNC_EVERY_MS) as SourceKind[]).map((kind) => {
    const cutoff = new Date(now.getTime() - SYNC_EVERY_MS[kind]).toISOString();
    return `and(kind.eq.${kind},or(last_attempt_at.is.null,last_attempt_at.lt.${cutoff}))`;
  });
  const { data, error } = await db
    .from('calendar_sources')
    .select('id')
    .neq('status', 'disabled')
    .or(due.join(','))
    .order('last_attempt_at', { ascending: true, nullsFirst: false })
    .limit(CRON_BATCH);
  if (error) throw error;
  return data.map((d) => d.id);
}
