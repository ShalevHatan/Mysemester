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
  | 'empty_export'
  | 'unrecognized'
  | 'too_many_connects'
  | (string & {});

const EXPIRED = 'הקישור למודל כבר לא עובד. צור קישור חדש במודל והדבק אותו כאן.';
const NOT_EXPORT = 'זה לא קישור ייצוא של לוח השנה במודל. העתק את הקישור מ״ייצוא לוח שנה״ ← ״קבל כתובת לוח שנה״.';
const UNAVAILABLE = 'המודל לא זמין כרגע. ננסה שוב אוטומטית.';

const Y_EXPIRED = 'הקישור לידיעון כבר לא עובד. העתק שוב את קישור היומן מתחנת המידע והדבק אותו כאן.';
const Y_NOT_EXPORT = 'זה לא קישור היומן האישי מתחנת המידע. העתק את הקישור לסנכרון היומן מתחנת המידע.';
const Y_UNAVAILABLE = 'תחנת המידע לא זמינה כרגע. ננסה שוב אוטומטית.';

const RATE_LIMITED = 'רוענן ממש עכשיו. אפשר לרענן שוב בעוד כמה דקות.';

const MESSAGES: Record<string, string> = {
  demo: 'בחשבון הדגמה אי אפשר לחבר מקורות.',
  // note_source_connect: more than 5 connects in 10 minutes.
  too_many_connects: 'חיברת מקורות כמה פעמים ברצף. אפשר לנסות שוב בעוד כמה דקות.',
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
  // The export arrived empty after one that had events: nothing was applied.
  empty_export: 'היומן מהמודל הגיע ריק, ולכן לא עדכנו כלום. אם זה לא צפוי, בדוק את הקישור במודל.',
  // Events arrived and none was recognized: nothing was applied.
  unrecognized: 'לא זיהינו אף מטלה בקובץ מהמודל, ולכן לא עדכנו כלום. אם שפת הממשק שלך במודל אינה עברית, העבר אותה לעברית ונסה שוב.',
};

const YEDION_MESSAGES: Record<string, string> = {
  ...MESSAGES,
  auth_or_moved: Y_EXPIRED,
  bad_content_type: Y_EXPIRED,
  decrypt: Y_EXPIRED,
  no_secret: Y_EXPIRED,
  invalid_url: Y_EXPIRED,
  http_4xx: Y_EXPIRED,
  not_https: Y_NOT_EXPORT,
  host_not_allowed: Y_NOT_EXPORT,
  path_not_allowed: Y_NOT_EXPORT,
  missing_params: Y_NOT_EXPORT,
  invalid: Y_NOT_EXPORT,
  network: Y_UNAVAILABLE,
  timeout: Y_UNAVAILABLE,
  http_5xx: Y_UNAVAILABLE,
  host_busy: 'תחנת המידע עמוסה כרגע. ננסה שוב אוטומטית.',
  empty_export: 'היומן מהידיעון הגיע ריק, ולכן לא עדכנו כלום. אם זה לא צפוי, בדוק את הקישור בתחנת המידע.',
  unrecognized: 'לא הצלחנו לקרוא אף אירוע ביומן מהידיעון, ולכן לא עדכנו כלום. ננסה שוב אוטומטית.',
};

/** A sync error code as a Hebrew sentence for the student; a code with no sentence of its own gets a general one. */
export function sourceErrorMessage(code: string, kind: 'moodle' | 'yedion' = 'moodle'): string {
  const table = kind === 'yedion' ? YEDION_MESSAGES : MESSAGES;
  return Object.hasOwn(table, code) ? table[code] : 'הסנכרון נכשל. ננסה שוב אוטומטית.';
}

/** Skips that mean no sync happened for a reason the student should hear about. */
export const REPORTED_SKIPS = new Set(['cooldown', 'host_busy']);

/** As much of a sync's result as the screen needs. */
export type SyncResultView = { sourceId: string; outcome: string; code?: string; kind?: 'moodle' | 'yedion' };

/** The one line shown after "רענן עכשיו": the first problem, or success, or nothing to refresh. */
export function refreshMessage(results: SyncResultView[]): { text: string; isError: boolean } {
  if (results.length === 0) return { text: 'אין מקורות לרענון.', isError: false };
  const failed = results.find(
    (r) => r.outcome === 'error' || (r.outcome === 'skipped_locked' && REPORTED_SKIPS.has(r.code ?? '')),
  );
  if (failed) return { text: sourceErrorMessage(failed.code ?? 'internal', failed.kind), isError: true };
  return { text: 'הסנכרון הושלם.', isError: false };
}
