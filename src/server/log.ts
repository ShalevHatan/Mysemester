import 'server-only';

const ALLOWED = [
  'sourceId',
  'userId',
  'runId',
  'code',
  'status',
  'durationMs',
  'added',
  'updated',
  'dueChanged',
  'missingFlagged',
  'skipped',
  // the counts of a Yedion sync (apply_yedion_sync): numbers only
  'seen',
  'sessions',
  'exams',
  'markers',
  'terms',
  'coursesCreated',
  'coursesMatched',
  'examsMissingFlagged',
  'sessionsDeleted',
  // cron.sync tally
  'success',
  'errors',
] as const;

type AllowedKey = (typeof ALLOWED)[number];
/** The only fields a log line may carry. */
export type LogFields = Partial<Record<AllowedKey, string | number>>;

// Any scheme (https, webcal, ...), plus the markers that survive a scheme-less paste: Moodle's
// export path and authtoken parameter, and the Yedion's token and id parameters.
const URL_LIKE = /[a-z][a-z0-9+.-]*:\/\/|authtoken=|export_execute|google_token=|google_innerid=/i;
const safe = (v: string): string => (URL_LIKE.test(v) ? '[redacted-url]' : v);

/** One JSON line to stdout. Only allowlisted keys survive; URL-looking strings are redacted. */
export function logEvent(name: string, fields: LogFields = {}): void {
  const line: Record<string, string | number> = {
    ts: new Date().toISOString(),
    event: safe(name),
  };
  for (const key of ALLOWED) {
    const v = fields[key];
    if (typeof v === 'string') line[key] = safe(v);
    else if (typeof v === 'number' && Number.isFinite(v)) line[key] = v;
  }
  process.stdout.write(JSON.stringify(line) + '\n');
}
