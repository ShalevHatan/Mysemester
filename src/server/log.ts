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
] as const;

type AllowedKey = (typeof ALLOWED)[number];
export type LogFields = Partial<Record<AllowedKey, string | number>>;

const URL_LIKE = /https?:\/\//i;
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
