import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { formatHours, toMinutes } from '@/domain/calendar';
import type { CalendarWeek } from '@/domain/calendar-view';

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const dayName = (day: string) => DAY_NAMES[new Date(`${day}T12:00:00Z`).getUTCDay()];
const shortDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${m}`;
};

type PlanItem = { id: string; title: string; minutes: number; time: string | null; color: string | null };

/**
 * "על מה אני עובד בשבוע הקרוב": the study time planned for each of the next seven days, and the
 * day's total across all courses. The plan is managed in the calendar.
 */
export function WeekPlanCard({ week, today, loadFailed }: { week: CalendarWeek | null; today: string; loadFailed: boolean }) {
  const title = 'על מה אני עובד בשבוע הקרוב';
  if (loadFailed || !week) {
    return (
      <Card title={title}>
        <p role="alert" className="text-danger">
          לא הצלחנו לטעון את התכנון. נסה לרענן את הדף.
        </p>
      </Card>
    );
  }

  const itemsOf = (day: string): PlanItem[] => [
    ...week.events
      .filter((e) => e.kind === 'study' && e.date === day)
      .map((e) => ({ id: e.id, title: e.title, minutes: toMinutes(e.end) - toMinutes(e.start), time: e.start, color: e.color })),
    ...week.untimed.filter((u) => u.day === day).map((u) => ({ id: u.id, title: u.title, minutes: u.minutes, time: null, color: u.color })),
  ];
  const planned = week.days.filter((d) => itemsOf(d).length > 0);

  return (
    <Card
      title={title}
      action={
        // The week of the last day shown: next week, except on Sunday when all seven days are this week.
        <Link href={`/calendar?week=${week.days[week.days.length - 1]}`} className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline underline-offset-4">
          לתכנון השבוע
        </Link>
      }
    >
      {planned.length === 0 ? (
        <p className="text-text-muted">עוד לא תכננת זמן למידה לשבוע הקרוב.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-separator">
          {planned.map((d) => (
            <li key={d} className="flex flex-col gap-1 py-2">
              <h3 className="flex items-baseline justify-between gap-3 text-sm font-semibold">
                <span>
                  {dayName(d)} <span className="tabular-nums">{shortDate(d)}</span>
                  {d === today ? <span className="font-normal text-text-muted"> · היום</span> : null}
                </span>
                <span className="tabular-nums text-text-muted">סה״כ {formatHours(week.totals[d] ?? 0)}</span>
              </h3>
              <ul className="flex flex-col gap-0.5">
                {itemsOf(d).map((i) => (
                  <li key={i.id} className="flex items-center gap-2 text-sm">
                    <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full" style={{ backgroundColor: i.color ?? 'var(--color-accent)' }} />
                    <bdi className="min-w-0 flex-1 truncate">{i.title}</bdi>
                    <span className="shrink-0 tabular-nums text-text-muted">
                      {formatHours(i.minutes)}
                      {i.time ? ` · ${i.time}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
