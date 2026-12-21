import { connection } from 'next/server';
import { logEvent } from '@/server/log';
import { isScheduledSyncLate } from '@/sync/sync-health';

/** The answer is kept for a minute, so repeated calls from outside do not each reach the database. */
const KEEP_MS = 60_000;
let kept: { at: number; ok: boolean } | null = null;

/** The commit this deployment was built from (Vercel sets it); 'dev' anywhere else. The repository is public, so it tells nothing new. */
const VERSION = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev';

/**
 * For an uptime monitor: 200 while the scheduled sync keeps up, 503 when it has fallen behind or
 * the database cannot be read. The body is one word and says nothing about students or sources.
 * The version goes in a header, X-Version: the monitor compares the body to "ok", so the body stays as it is.
 */
export async function GET(): Promise<Response> {
  await connection();
  const now = Date.now();
  if (!kept || now - kept.at > KEEP_MS) {
    let ok: boolean;
    try {
      ok = !(await isScheduledSyncLate(now));
    } catch {
      ok = false;
    }
    if (!ok) logEvent('health', { status: 'error', code: 'sync_late' });
    kept = { at: now, ok };
  }
  return new Response(kept.ok ? 'ok' : 'late', { status: kept.ok ? 200 : 503, headers: { 'Cache-Control': 'no-store', 'X-Version': VERSION } });
}
