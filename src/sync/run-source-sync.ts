import 'server-only';
import { normalizeCourseName } from '@/domain/course-name';
import { mapMoodleCalendar } from '@/ical/moodle';
import { mapYedionCalendar } from '@/ical/yedion';
import type { Json } from '@/lib/supabase/database.types';
import { decryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { logEvent } from '@/server/log';
import { createAdminClient } from '@/server/supabase/admin';
import { courseColor } from '@/sync/course-color';
import { fetchIcal, MOODLE_MEDIA_TYPES, YEDION_MEDIA_TYPES } from '@/sync/fetch-ical';
import { type SourceKind, validateSourceUrl } from '@/sync/source-url';

/** How a sync ended. `skipped_locked`: it never started (already running, too soon, the host is busy, or the source is disabled). */
export type SyncOutcome = 'success' | 'error' | 'skipped_locked';
export type SyncResult = { outcome: SyncOutcome; code?: string; counts?: Record<string, number> };
/** What a caller or a test may replace. */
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

const COUNT_KEYS: Record<SourceKind, readonly string[]> = {
  moodle: ['added', 'updated', 'dueChanged', 'missingFlagged', 'skipped', 'seen'],
  // The keys apply_yedion_sync returns.
  yedion: [
    'seen',
    'sessions',
    'exams',
    'markers',
    'terms',
    'coursesCreated',
    'coursesMatched',
    'examsMissingFlagged',
    'sessionsDeleted',
    'skipped',
  ],
};

/** The counts the database reported, kept to the keys this kind is known to have; a missing or non-numeric one is 0. */
function toCounts(kind: SourceKind, raw: Json): Record<string, number> {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const counts: Record<string, number> = {};
  for (const k of COUNT_KEYS[kind]) {
    const v = obj[k];
    counts[k] = typeof v === 'number' ? v : 0;
  }
  return counts;
}

type Db = ReturnType<typeof createAdminClient>;

/** Map a Moodle export and apply it in one transaction. Throws SyncError('parse' | 'unrecognized' | 'apply'). */
async function applyMoodle(db: Db, sourceId: string, body: string): Promise<Json> {
  // A body without BEGIN:VCALENDAR (NotACalendarError) aborts with no writes.
  let mapped: ReturnType<typeof mapMoodleCalendar>;
  try {
    mapped = mapMoodleCalendar(body);
  } catch {
    throw new SyncError('parse');
  }
  // Events arrived and none was recognized (a Moodle in another language, a changed format).
  // Applying that would flag every future item as missing, so nothing is written.
  if (mapped.items.length === 0 && mapped.skipped > 0) throw new SyncError('unrecognized');
  const items = mapped.items.map((i) => ({
    ...i,
    course: { ...i.course, nameKey: normalizeCourseName(i.course.name), color: courseColor(i.course.code) },
  }));
  const applied = await db.rpc('apply_moodle_sync', {
    p_source_id: sourceId,
    p_items: items as unknown as Json,
    p_skipped: mapped.skipped,
  });
  if (applied.error) throw new SyncError('apply');
  return applied.data;
}

/** `seen` of the source's latest successful run, or 0 when it never succeeded. Throws SyncError('db'). */
async function lastSuccessSeen(db: Db, sourceId: string): Promise<number> {
  const last = await db
    .from('sync_runs')
    .select('counts')
    .eq('source_id', sourceId)
    .eq('outcome', 'success')
    .order('finished_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (last.error) throw new SyncError('db');
  const counts = last.data?.counts;
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return 0;
  return typeof counts.seen === 'number' ? counts.seen : 0;
}

/**
 * Map a Yedion calendar and apply it in one transaction.
 * Throws SyncError('parse' | 'unrecognized' | 'empty_export' | 'db' | 'apply').
 */
async function applyYedion(db: Db, sourceId: string, body: string): Promise<Json> {
  let mapped: ReturnType<typeof mapYedionCalendar>;
  try {
    mapped = mapYedionCalendar(body);
  } catch {
    throw new SyncError('parse');
  }
  // Zero-event guard: an export with nothing in it, after one that had events, is far
  // more likely a Yedion fault than an empty semester. Applying it would delete every
  // future session and flag every future exam, so nothing is written. A source that
  // never succeeded (or whose last success was empty too) applies it as usual.
  const seen = mapped.sessions.length + mapped.exams.length + mapped.markers.length;
  // Events arrived and none could be read: a changed format, not an empty semester.
  if (seen === 0 && mapped.skipped > 0) throw new SyncError('unrecognized');
  if (seen === 0 && (await lastSuccessSeen(db, sourceId)) > 0) throw new SyncError('empty_export');
  // Colors are chosen here, never in SQL; the database uses one only when it creates a course.
  const courses = new Map<string, { nameKey: string; name: string; color: string }>();
  for (const { course } of [...mapped.sessions, ...mapped.exams]) {
    if (!courses.has(course.nameKey)) {
      courses.set(course.nameKey, { ...course, color: courseColor(`y:${course.nameKey}`) });
    }
  }
  const { skipped, ...rest } = mapped;
  const applied = await db.rpc('apply_yedion_sync', {
    p_source_id: sourceId,
    p_payload: { ...rest, courses: [...courses.values()] } as unknown as Json,
    p_skipped: skipped,
  });
  if (applied.error) throw new SyncError('apply');
  return applied.data;
}

/**
 * One locked sync of one source, by its kind (moodle or yedion):
 * claim lock -> read kind -> decrypt URL -> validate -> fetch -> map -> apply (one transaction)
 * -> update source -> record run.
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
    // A refused sync the user started (minInterval is set only there) is answered and logged, not
    // stored: otherwise every press of "refresh" added a row, with no ceiling. Scheduled skips stay.
    const run = deps.minInterval
      ? null
      : await db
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
      runId: run?.data?.id,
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
    // 2. The kind comes from the row, never from the caller.
    const row = await db.from('calendar_sources').select('kind').eq('id', sourceId).single();
    if (row.error || !row.data) throw new SyncError('db');
    // An unknown kind is never guessed as Moodle: nothing is decrypted or fetched for it.
    if (!Object.hasOwn(COUNT_KEYS, row.data.kind)) throw new SyncError('db');
    const kind = row.data.kind as SourceKind;

    // Decrypt the sealed URL; the AAD binds it to this exact row.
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
    // A link of the other kind (or any other host) never reaches the network.
    const checked = validateSourceUrl(kind, plain);
    if (!checked.ok) throw new SyncError('invalid_url');

    // 3. Fetch (no redirects, size and time limited).
    const fetched = await fetchIcal(checked.url, {
      fetchImpl: deps.fetchImpl,
      allowedMediaTypes: kind === 'yedion' ? YEDION_MEDIA_TYPES : MOODLE_MEDIA_TYPES,
    });
    if (!fetched.ok) throw new SyncError(fetched.code);

    // 4-5. Map, then apply in one transaction.
    const applied =
      kind === 'yedion'
        ? await applyYedion(db, sourceId, fetched.body)
        : await applyMoodle(db, sourceId, fetched.body);
    // Join Yedion courses that have one certain Moodle course. Best effort: the sync already
    // succeeded, and a course left unjoined still waits for the student.
    const matched = await db.rpc('auto_match_courses', { p_source_id: sourceId });
    if (matched.error) logEvent('sync.auto_match', { sourceId, userId, status: 'error' });
    result = { outcome: 'success', counts: toCounts(kind, applied) };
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
  const updated = await db.from('calendar_sources').update(sourceUpdate).eq('id', sourceId);
  // The run's own result stands (what was applied is saved), but the row still shows the previous
  // attempt and keeps its lock until it expires. Without this line nothing would say why.
  if (updated.error) logEvent('sync.source_update', { sourceId, userId, status: 'error', code: 'db' });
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
