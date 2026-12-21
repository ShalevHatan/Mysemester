/** The two sources a student connects: Moodle (assignments and quizzes) and the Yedion (classes and exams). */
export type SourceKind = 'moodle' | 'yedion';

const HOUR_MS = 60 * 60 * 1000;

/** How often each kind of source is synced: Moodle every 3 hours, the Yedion every 6. */
export const SYNC_EVERY_MS = { moodle: 3 * HOUR_MS, yedion: 6 * HOUR_MS } as const;

/** A source whose last success is older than this many rounds of its pace may be out of date. */
const STALE_AFTER_ROUNDS = 2;

/** Codes that mean the link stopped working (only a new link fixes them): often lost institutional access. */
const ACCESS_LOST = new Set(['auth_or_moved', 'bad_content_type', 'decrypt', 'no_secret', 'invalid_url', 'http_4xx']);

/** A source as the database holds it. */
export type SourceRow = {
  created_at: string;
  status: string;
  last_success_at: string | null;
  last_error_code: string | null;
};

/** The state of one connected source, as every screen reads it. */
export type SourceHealth = {
  connectedAt: string;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
  /** Data has arrived at least once. */
  synced: boolean;
  /**
   * The data may be out of date: the last attempt failed, there was never a success, or the
   * last success is older than twice the kind's pace (6 hours for Moodle, 12 for the Yedion).
   */
  stale: boolean;
  /** The link stopped working: only a new one fixes it. */
  accessLost: boolean;
  /**
   * "החיבור נכשל" when the source is in error, or no sync ever succeeded and the last attempt
   * failed. "עדיין לא סונכרן" before the first successful sync (e.g. the first attempt was
   * deferred by the cooldown): "מחובר" is shown only once data has actually arrived.
   */
  label: 'מחובר' | 'החיבור נכשל' | 'עדיין לא סונכרן';
};

/** What a source's row says about it at `now`. */
export function sourceHealth(kind: SourceKind, row: SourceRow, now: number): SourceHealth {
  const { last_success_at: lastSuccessAt, last_error_code: lastErrorCode } = row;
  const synced = lastSuccessAt !== null;
  const failed = row.status === 'error' || (!synced && lastErrorCode !== null);
  return {
    connectedAt: row.created_at,
    lastSuccessAt,
    lastErrorCode,
    synced,
    stale: lastErrorCode !== null || !lastSuccessAt || now - Date.parse(lastSuccessAt) > STALE_AFTER_ROUNDS * SYNC_EVERY_MS[kind],
    accessLost: lastErrorCode !== null && ACCESS_LOST.has(lastErrorCode),
    label: failed ? 'החיבור נכשל' : synced ? 'מחובר' : 'עדיין לא סונכרן',
  };
}

/**
 * The latest successful sync read an export with no items (`seen` is 0). Such an
 * export flags every future item as missing, so the sources card says so.
 */
export function isEmptyExport(counts: unknown): boolean {
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return false;
  return (counts as { seen?: unknown }).seen === 0;
}
