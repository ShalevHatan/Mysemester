import 'server-only';
import { SYNC_EVERY_MS, type SourceKind } from '@/domain/source-health';
import { createAdminClient } from '@/server/supabase/admin';

/** A source's kind, when it was connected and when a sync last tried it. */
export type AttemptRow = { kind: string; created_at: string; last_attempt_at: string | null };

/** A source not tried for this many rounds of its pace means the scheduled sync is not keeping up. */
const LATE_AFTER_ROUNDS = 2;

/**
 * Whether the scheduled sync has fallen behind: some source that should be synced was not tried
 * for twice its pace (6 hours for Moodle, 12 for the Yedion). A stopped schedule, a missing Vault
 * secret and more sources than one run can take all look like this. A failed attempt is still an
 * attempt: a link that stopped working is the student's to fix and is shown to them.
 */
export function scheduledSyncIsLate(rows: AttemptRow[], now: number): boolean {
  return rows.some((r) => {
    if (!Object.hasOwn(SYNC_EVERY_MS, r.kind)) return false;
    const limit = SYNC_EVERY_MS[r.kind as SourceKind] * LATE_AFTER_ROUNDS;
    return now - Date.parse(r.last_attempt_at ?? r.created_at) > limit;
  });
}

/**
 * Reads only what the answer needs: when each enabled source was last tried. Across all students,
 * so with the admin client, which stays in this folder. Throws when the query fails.
 */
export async function isScheduledSyncLate(now: number): Promise<boolean> {
  const { data, error } = await createAdminClient().from('calendar_sources').select('kind, created_at, last_attempt_at').neq('status', 'disabled');
  if (error) throw new Error('load sources');
  return scheduledSyncIsLate(data, now);
}
