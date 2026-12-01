import 'server-only';
import { mapMoodleCalendar } from '@/ical/moodle';
import type { Json } from '@/lib/supabase/database.types';
import { decryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { logEvent } from '@/server/log';
import { createAdminClient } from '@/server/supabase/admin';
import { courseColor } from '@/sync/course-color';
import { fetchIcal } from '@/sync/fetch-ical';
import { validateMoodleUrl } from '@/sync/source-url';

export type SyncOutcome = 'success' | 'error' | 'skipped_locked';
export type SyncResult = { outcome: SyncOutcome; code?: string; counts?: Record<string, number> };
export type SyncDeps = {
  fetchImpl?: typeof fetch;
  now?: () => Date;
  /**
   * Postgres interval since the last attempt before another claim is allowed.
   * User-started syncs pass '2 minutes'; cron leaves the default '0' (it already selects by age).
   */
  minInterval?: string;
};

const MAX_FAILURES = 5;
const SUPPORTED_KEY_VERSION = 1;

/** A failure with a stable, non-secret code. Messages from lower layers are never kept. */
class SyncError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const COUNT_KEYS = ['added', 'updated', 'dueChanged', 'missingFlagged', 'skipped', 'seen'] as const;

function toCounts(raw: Json): Record<string, number> {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const counts: Record<string, number> = {};
  for (const k of COUNT_KEYS) {
    const v = obj[k];
    counts[k] = typeof v === 'number' ? v : 0;
  }
  return counts;
}

/**
 * One locked sync of one Moodle source:
 * claim lock -> decrypt URL -> fetch -> map -> apply (one transaction) -> update source -> record run.
 * Logs only ids, codes, counts and duration; never the URL, token or body.
 */
export async function runSourceSync(sourceId: string, deps: SyncDeps = {}): Promise<SyncResult> {
  const now = deps.now ?? (() => new Date());
  const startedAt = now();
  const db = createAdminClient();

  // 1. Atomic lock on the database clock, with the cooldown and the per-host cap.
  //    Anything but 'claimed' takes the not-claimed path below (skipped_locked).
  const claim = await db.rpc('claim_source_sync', {
    p_source_id: sourceId,
    p_min_interval: deps.minInterval ?? '0',
  });
  if (claim.error) {
    logEvent('sync.run', { sourceId, status: 'error', code: 'lock' });
    return { outcome: 'error', code: 'lock' };
  }
  const claimRow = claim.data?.[0];
  if (!claimRow) {
    logEvent('sync.run', { sourceId, status: 'error', code: 'source_not_found' });
    return { outcome: 'error', code: 'source_not_found' };
  }
  if (claimRow.result !== 'claimed') {
    // 'disabled' is the user's choice, not a lock: no code, as before.
    const code = claimRow.result === 'disabled' ? undefined : claimRow.result;
    const run = await db
      .from('sync_runs')
      .insert({
        user_id: claimRow.user_id,
        source_id: sourceId,
        started_at: startedAt.toISOString(),
        finished_at: now().toISOString(),
        outcome: 'skipped_locked',
        error_code: code ?? null,
      })
      .select('id')
      .single();
    logEvent('sync.run', {
      sourceId,
      userId: claimRow.user_id,
      runId: run.data?.id,
      status: 'skipped_locked',
      code,
      durationMs: now().getTime() - startedAt.getTime(),
    });
    return code ? { outcome: 'skipped_locked', code } : { outcome: 'skipped_locked' };
  }
  const claimed = claimRow;

  const userId = claimed.user_id;
  let result: SyncResult;
  try {
    // 2. Decrypt the sealed URL; the AAD binds it to this exact row.
    const secret = await db
      .from('calendar_source_secrets')
      .select('ciphertext, iv, auth_tag, key_version')
      .eq('source_id', sourceId)
      .eq('user_id', userId)
      .maybeSingle();
    if (secret.error) throw new SyncError('db');
    if (!secret.data) throw new SyncError('no_secret');
    if (secret.data.key_version !== SUPPORTED_KEY_VERSION) throw new SyncError('decrypt');
    let plain: string;
    try {
      plain = decryptSecret(
        {
          ciphertext: secret.data.ciphertext,
          iv: secret.data.iv,
          authTag: secret.data.auth_tag,
          keyVersion: secret.data.key_version,
        },
        loadTokenKey(),
        `${userId}:${sourceId}`,
      );
    } catch {
      throw new SyncError('decrypt');
    }
    const checked = validateMoodleUrl(plain);
    if (!checked.ok) throw new SyncError('invalid_url');

    // 3. Fetch (no redirects, size and time limited).
    const fetched = await fetchIcal(checked.url, { fetchImpl: deps.fetchImpl });
    if (!fetched.ok) throw new SyncError(fetched.code);

    // 4. Map. Any parse failure (UnsupportedDateError, or NotACalendarError for a body
    //    without BEGIN:VCALENDAR) aborts with no writes.
    let mapped: ReturnType<typeof mapMoodleCalendar>;
    try {
      mapped = mapMoodleCalendar(fetched.body);
    } catch {
      throw new SyncError('parse');
    }

    // 5. Apply in one transaction.
    const items = mapped.items.map((i) => ({
      ...i,
      course: { ...i.course, color: courseColor(i.course.code) },
    }));
    const applied = await db.rpc('apply_moodle_sync', {
      p_source_id: sourceId,
      p_items: items as unknown as Json,
      p_skipped: mapped.skipped,
    });
    if (applied.error) throw new SyncError('apply');
    result = { outcome: 'success', counts: toCounts(applied.data) };
  } catch (e) {
    result = { outcome: 'error', code: e instanceof SyncError ? e.code : 'internal' };
  }

  // 6. Update the source and release the lock, whatever happened above.
  const finishedAt = now();
  const failures = result.outcome === 'success' ? 0 : claimed.consecutive_failures + 1;
  const sourceUpdate =
    result.outcome === 'success'
      ? {
          last_attempt_at: finishedAt.toISOString(),
          last_success_at: finishedAt.toISOString(),
          last_error_code: null,
          consecutive_failures: 0,
          locked_until: null,
        }
      : {
          last_attempt_at: finishedAt.toISOString(),
          last_error_code: result.code ?? 'internal',
          consecutive_failures: failures,
          locked_until: null,
        };
  await db.from('calendar_sources').update(sourceUpdate).eq('id', sourceId);
  // Status moves only between 'active' and 'error'. 'disabled' is the user's choice
  // (possibly made while this run was in flight) and is never overridden.
  if (result.outcome === 'success') {
    await db.from('calendar_sources').update({ status: 'active' }).eq('id', sourceId).eq('status', 'error');
  } else if (failures >= MAX_FAILURES) {
    await db.from('calendar_sources').update({ status: 'error' }).eq('id', sourceId).eq('status', 'active');
  }

  // 7. Record the run and log it.
  const run = await db
    .from('sync_runs')
    .insert({
      user_id: userId,
      source_id: sourceId,
      started_at: startedAt.toISOString(),
      finished_at: finishedAt.toISOString(),
      outcome: result.outcome,
      counts: result.counts ?? {},
      error_code: result.code ?? null,
    })
    .select('id')
    .single();
  logEvent('sync.run', {
    sourceId,
    userId,
    runId: run.data?.id,
    status: result.outcome,
    code: result.code,
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    ...result.counts,
  });
  return result;
}
