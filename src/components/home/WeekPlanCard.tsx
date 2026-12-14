import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { formatHours } from '@/domain/calendar';
import { weekPlan, type CalendarWeek, type PlanDay } from '@/domain/calendar-view';

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const dayName = (day: string) => DAY_NAMES[new Date(`${day}T12:00:00Z`).getUTCDay()];
const shortDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${m}`;
};
/** Days shown before "ועוד", so the card stays short. */
const SHOWN_DAYS = 4;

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

  const plan = weekPlan(week);
  const rest = plan.length - SHOWN_DAYS;
  const dayOf = (d: PlanDay) => (
    <li key={d.day} className="flex flex-col gap-2 py-3">
      <h3 className="flex items-baseline justify-between gap-3 text-sm font-semibold">
        <span>
          {dayName(d.day)} <span className="tabular-nums">{shortDate(d.day)}</span>
          {d.day === today ? <span className="font-normal text-text-muted"> · היום</span> : null}
        </span>
        <span className="tabular-nums text-text-muted">סה״כ {formatHours(d.minutes)}</span>
      </h3>
      {d.courses.map((c) => (
        <div key={c.name} className="border-s-[3px] ps-3" style={{ borderColor: c.color ?? 'var(--color-accent)' }}>
          <p className="flex items-baseline justify-between gap-3 text-sm font-medium">
            <bdi className="min-w-0">{c.name}</bdi>
            <span className="shrink-0 tabular-nums font-normal text-text-muted">{formatHours(c.minutes)}</span>
          </p>
          <ul className="flex flex-col">
            {c.rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2 py-0.5 text-sm">
                <span className="tabular-nums text-text-muted">
                  {r.start && r.end ? <span dir="ltr">{r.start}–{r.end}</span> : `ללא שעה · ${formatHours(r.minutes)}`}
                </span>
                {r.continued ? <span className="text-text-muted">המשך</span> : <bdi className="min-w-0 break-words">{r.task}</bdi>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </li>
  );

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
      {plan.length === 0 ? (
        <p className="text-text-muted">עוד לא תכננת זמן למידה לשבוע הקרוב.</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-separator">{plan.slice(0, SHOWN_DAYS).map(dayOf)}</ul>
          {rest > 0 ? (
            <details className="border-t border-separator">
              <summary className="pressable inline-flex min-h-11 cursor-pointer items-center rounded-[10px] px-2 text-sm font-medium text-accent hover:bg-fill">
                {rest === 1 ? 'ועוד יום אחד' : `ועוד ${rest} ימים`}
              </summary>
              <ul className="flex flex-col divide-y divide-separator">{plan.slice(SHOWN_DAYS).map(dayOf)}</ul>
            </details>
          ) : null}
        </>
      )}
    </Card>
  );
}
