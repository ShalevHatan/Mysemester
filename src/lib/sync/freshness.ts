const HOUR_MS = 60 * 60 * 1000;

/** Twice each kind's sync cadence: Moodle every 3 hours, the Yedion every 6. */
export const STALE_AFTER_MS = { moodle: 6 * HOUR_MS, yedion: 12 * HOUR_MS } as const;

/**
 * The data may be out of date: the last attempt failed, there was never a success, or the
 * last success is older than twice the kind's cadence (6 hours for Moodle, 12 for the Yedion).
 */
export function isStale(
  lastSuccessAt: string | null,
  lastErrorCode: string | null,
  now: number = Date.now(),
  kind: 'moodle' | 'yedion' = 'moodle',
): boolean {
  return lastErrorCode !== null || !lastSuccessAt || now - Date.parse(lastSuccessAt) > STALE_AFTER_MS[kind];
}
