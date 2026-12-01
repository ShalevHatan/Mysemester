/** Codes the sources screen can show: URL validation reasons, sync error codes and the refresh limiter. */
export type SourceErrorCode =
  | 'invalid'
  | 'not_https'
  | 'host_not_allowed'
  | 'path_not_allowed'
  | 'missing_params'
  | 'auth_or_moved'
  | 'bad_content_type'
  | 'network'
  | 'timeout'
  | 'http_5xx'
  | 'rate_limited'
  | 'cooldown'
  | 'host_busy'
  | (string & {});

const EXPIRED = 'הקישור למודל כבר לא עובד. צור קישור חדש במודל והדבק אותו כאן.';
const NOT_EXPORT = 'זה לא קישור ייצוא של לוח השנה במודל. העתק את הקישור מ״ייצוא לוח שנה״ ← ״קבל כתובת לוח שנה״.';
const UNAVAILABLE = 'המודל לא זמין כרגע. ננסה שוב אוטומטית.';

const RATE_LIMITED = 'רוענן ממש עכשיו. אפשר לרענן שוב בעוד כמה דקות.';

const MESSAGES: Record<string, string> = {
  auth_or_moved: EXPIRED,
  // Moodle answered with a login page instead of a calendar.
  bad_content_type: EXPIRED,
  // The stored link cannot be read or is no longer a valid export link, or Moodle
  // refused it: only a new link fixes these.
  decrypt: EXPIRED,
  no_secret: EXPIRED,
  invalid_url: EXPIRED,
  http_4xx: EXPIRED,
  not_https: NOT_EXPORT,
  host_not_allowed: NOT_EXPORT,
  path_not_allowed: NOT_EXPORT,
  missing_params: NOT_EXPORT,
  invalid: NOT_EXPORT,
  network: UNAVAILABLE,
  timeout: UNAVAILABLE,
  http_5xx: UNAVAILABLE,
  rate_limited: RATE_LIMITED,
  // claim_source_sync refusals (outcome skipped_locked).
  cooldown: RATE_LIMITED,
  host_busy: 'המודל עמוס כרגע. ננסה שוב אוטומטית.',
};

export function sourceErrorMessage(code: string): string {
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : 'הסנכרון נכשל. ננסה שוב אוטומטית.';
}

/** Skips that mean no sync happened for a reason the student should hear about. */
export const REPORTED_SKIPS = new Set(['cooldown', 'host_busy']);

export type SyncResultView = { sourceId: string; outcome: string; code?: string };

/** The one line shown after "רענן עכשיו": the first problem, or success, or nothing to refresh. */
export function refreshMessage(results: SyncResultView[]): { text: string; isError: boolean } {
  if (results.length === 0) return { text: 'אין מקורות לרענון.', isError: false };
  const failed = results.find(
    (r) => r.outcome === 'error' || (r.outcome === 'skipped_locked' && REPORTED_SKIPS.has(r.code ?? '')),
  );
  if (failed) return { text: sourceErrorMessage(failed.code ?? 'internal'), isError: true };
  return { text: 'הסנכרון הושלם.', isError: false };
}
