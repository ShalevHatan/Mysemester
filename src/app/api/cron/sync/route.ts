import { timingSafeEqual } from 'node:crypto';
import { createAdminClient } from '@/server/supabase/admin';
import { logEvent } from '@/server/log';
import { selectDueSources } from '@/sync/due-sources';
import { runSourceSync } from '@/sync/run-source-sync';

// Up to 20 sequential syncs; pg_net waits 290 s for this answer (see trigger_sync).
export const maxDuration = 300;

/** Whether the Authorization header is `Bearer <CRON_SECRET>`, compared in constant time. With no secret set, nobody gets in. */
function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  // timingSafeEqual throws on different lengths, so check them first.
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Scheduled sync of Moodle sources not tried in 3 hours and Yedion sources not tried in 6. Answers with numbers only. */
export async function POST(request: Request): Promise<Response> {
  if (!authorized(request.headers.get('authorization'))) return new Response(null, { status: 401 });

  const db = createAdminClient();
  let ids: string[];
  try {
    ids = await selectDueSources(db, new Date());
  } catch {
    logEvent('cron.sync', { status: 'error', code: 'select' });
    return Response.json({ selected: 0, success: 0, error: 1, skipped: 0 }, { status: 500 });
  }

  const tally = { selected: ids.length, success: 0, error: 0, skipped: 0 };
  // One at a time: each run holds a lock and a network call, and the batch is small.
  for (const id of ids) {
    const r = await runSourceSync(id);
    if (r.outcome === 'success') tally.success++;
    else if (r.outcome === 'error') tally.error++;
    else tally.skipped++;
  }
  logEvent('cron.sync', { status: 'success', success: tally.success, errors: tally.error, skipped: tally.skipped });
  return Response.json(tally);
}
