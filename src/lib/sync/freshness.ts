const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

/** The data may be out of date: the last attempt failed, there was never a success, or it is over 6 hours old. */
export function isStale(lastSuccessAt: string | null, lastErrorCode: string | null, now: number = Date.now()): boolean {
  return lastErrorCode !== null || !lastSuccessAt || now - Date.parse(lastSuccessAt) > STALE_AFTER_MS;
}
