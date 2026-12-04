const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'] as const;
const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const parts = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jerusalem',
  weekday: 'short',
  day: 'numeric',
  month: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/**
 * "רביעי 2.12, 23:59" in Asia/Jerusalem; "רביעי 2.12" for an item due on the day with no hour
 * (`hasTime` false). Weekday names are mapped by hand, so no locale data is needed.
 */
export function formatDue(iso: string, hasTime: boolean = true): string {
  const p: Record<string, string> = {};
  for (const { type, value } of parts.formatToParts(new Date(iso))) p[type] = value;
  const day = DAYS[WEEKDAY_INDEX[p.weekday] ?? 0];
  return hasTime ? `${day} ${p.day}.${p.month}, ${p.hour}:${p.minute}` : `${day} ${p.day}.${p.month}`;
}
