// en-CA formats as YYYY-MM-DD, so Jerusalem days compare as strings.
const localDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const DAY_MS = 24 * 60 * 60 * 1000;

/** The calendar day (YYYY-MM-DD) of an instant, in Asia/Jerusalem. */
export function jerusalemDay(iso: string | Date): string {
  return localDate.format(typeof iso === 'string' ? new Date(iso) : iso);
}

/** A day as the UTC midnight that opens it, for day arithmetic; utcMsToDay is the way back. */
function dayToUtcMs(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function utcMsToDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** The Sunday (YYYY-MM-DD) of the week that contains `day`. Weeks run Sunday..Saturday. */
export function weekStart(day: string): string {
  const ms = dayToUtcMs(day);
  return utcMsToDay(ms - new Date(ms).getUTCDay() * DAY_MS);
}

/** Whole calendar days from `a` to `b` (negative when b is earlier). Unaffected by DST. */
export function daysBetween(a: string, b: string): number {
  return Math.round((dayToUtcMs(b) - dayToUtcMs(a)) / DAY_MS);
}
