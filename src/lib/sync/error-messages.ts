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
  | (string & {});

const EXPIRED = 'הקישור למודל כבר לא עובד. צור קישור חדש במודל והדבק אותו כאן.';
const NOT_EXPORT = 'זה לא קישור ייצוא של לוח השנה במודל. העתק את הקישור מ״ייצוא לוח שנה״ ← ״קבל כתובת לוח שנה״.';
const UNAVAILABLE = 'המודל לא זמין כרגע. ננסה שוב אוטומטית.';

const MESSAGES: Record<string, string> = {
  auth_or_moved: EXPIRED,
  // Moodle answered with a login page instead of a calendar.
  bad_content_type: EXPIRED,
  not_https: NOT_EXPORT,
  host_not_allowed: NOT_EXPORT,
  path_not_allowed: NOT_EXPORT,
  missing_params: NOT_EXPORT,
  invalid: NOT_EXPORT,
  network: UNAVAILABLE,
  timeout: UNAVAILABLE,
  http_5xx: UNAVAILABLE,
  rate_limited: 'רוענן ממש עכשיו. אפשר לרענן שוב בעוד כמה דקות.',
};

export function sourceErrorMessage(code: string): string {
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code] : 'הסנכרון נכשל. ננסה שוב אוטומטית.';
}
