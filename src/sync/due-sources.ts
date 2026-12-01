import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

export const CRON_BATCH = 20;
const HOUR_MS = 60 * 60 * 1000;
/** How long after the last attempt a source of each kind is due again. */
const DUE_AFTER_MS = { moodle: 3 * HOUR_MS, yedion: 6 * HOUR_MS } as const;

/**
 * Sources the scheduled sync should try now: never tried, or last tried over 3 hours
 * (Moodle) or 6 hours (Yedion) before `now`; never disabled ones. One list across
 * both kinds, oldest attempt first, at most 20.
 */
export async function selectDueSources(db: SupabaseClient<Database>, now: Date): Promise<string[]> {
  const due = (Object.keys(DUE_AFTER_MS) as (keyof typeof DUE_AFTER_MS)[]).map((kind) => {
    const cutoff = new Date(now.getTime() - DUE_AFTER_MS[kind]).toISOString();
    return `and(kind.eq.${kind},or(last_attempt_at.is.null,last_attempt_at.lt.${cutoff}))`;
  });
  const { data, error } = await db
    .from('calendar_sources')
    .select('id')
    .neq('status', 'disabled')
    .or(due.join(','))
    .order('last_attempt_at', { ascending: true, nullsFirst: true })
    .limit(CRON_BATCH);
  if (error) throw error;
  return data.map((d) => d.id);
}
