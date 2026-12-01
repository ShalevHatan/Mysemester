import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

export const CRON_BATCH = 20;
const DUE_AFTER_MS = 3 * 60 * 60 * 1000;

/**
 * Moodle sources the scheduled sync should try now: never tried, or last tried over
 * 3 hours before `now`; never disabled ones. Oldest attempt first, at most 20.
 */
export async function selectDueSources(db: SupabaseClient<Database>, now: Date): Promise<string[]> {
  const cutoff = new Date(now.getTime() - DUE_AFTER_MS).toISOString();
  const { data, error } = await db
    .from('calendar_sources')
    .select('id')
    .eq('kind', 'moodle')
    .neq('status', 'disabled')
    .or(`last_attempt_at.is.null,last_attempt_at.lt.${cutoff}`)
    .order('last_attempt_at', { ascending: true, nullsFirst: true })
    .limit(CRON_BATCH);
  if (error) throw error;
  return data.map((d) => d.id);
}
