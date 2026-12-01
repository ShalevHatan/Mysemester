import { timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/server/supabase/admin';
import { logEvent } from '@/server/log';
import { runSourceSync } from '@/sync/run-source-sync';

// Up to 20 sequential syncs; pg_net waits 290 s for this answer (see trigger_sync).
export const maxDuration = 300;

const BATCH = 20;
const STALE_AFTER_MS = 3 * 60 * 60 * 1000;

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  // timingSafeEqual throws on different lengths, so check them first.
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Scheduled sync of Moodle sources not tried in the last 3 hours. Answers with numbers only. */
export async function POST(request: Request): Promise<Response> {
  if (!authorized(request.headers.get('authorization'))) return new Response(null, { status: 401 });

  const db = createAdminClient();
  const cutoff = new Date(Date.now() - STALE_AFTER_MS).toISOString();
  const { data, error } = await db
    .from('calendar_sources')
    .select('id')
    .eq('kind', 'moodle')
    .neq('status', 'disabled')
    .or(`last_attempt_at.is.null,last_attempt_at.lt.${cutoff}`)
    .order('last_attempt_at', { ascending: true, nullsFirst: true })
    .limit(BATCH);
  if (error) {
    logEvent('cron.sync', { status: 'error', code: 'select' });
    return Response.json({ selected: 0, success: 0, error: 1, skipped: 0 }, { status: 500 });
  }

  const tally = { selected: data.length, success: 0, error: 0, skipped: 0 };
  // One at a time: each run holds a lock and a network call, and the batch is small.
  for (const { id } of data) {
    const r = await runSourceSync(id);
    if (r.outcome === 'success') tally.success++;
    else if (r.outcome === 'error') tally.error++;
    else tally.skipped++;
  }
  logEvent('cron.sync', { status: 'success', added: tally.success, skipped: tally.skipped });
  return Response.json(tally);
}
