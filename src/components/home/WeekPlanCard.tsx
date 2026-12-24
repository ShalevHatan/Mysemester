'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AllocationDialog, type AllocationEdit } from '@/components/calendar/CalendarDialogs';
import { StudyMark } from '@/components/calendar/StudyMark';
import { useNow } from '@/components/calendar/use-now';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { TimeRange } from '@/components/ui/TimeRange';
import { formatHours } from '@/domain/calendar';
import { planLinkLabel, weekPlan, type CalendarWeek, type PlanDay, type PlanRow } from '@/domain/calendar-view';

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
/** The Hebrew weekday name of a day, and the day as "1.12". */
const dayName = (day: string) => DAY_NAMES[new Date(`${day}T12:00:00Z`).getUTCDay()];
const shortDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${m}`;
};
/** A day's tile: the frame's glass, a step brighter than the card under it. */
const TILE =
  'rounded-2xl border border-[color:var(--glass-control-border)] bg-[var(--glass-control)] shadow-[inset_0_1px_0_var(--glass-highlight),0_2px_6px_rgba(16,40,48,0.08),0_12px_28px_rgba(16,60,80,0.2)]';

/**
 * "על מה אני עובד בשבוע הקרוב": the study time planned for each of the next seven days, and the
 * day's total across all courses. Pressing a session opens the calendar's own edit dialog (topic,
 * day, duration, hour, remove); the plan as a whole is managed in the calendar.
 * Study time that has started is marked here, beside its row: "למדתי" / "לא הספקתי" (StudyMark).
 */
export function WeekPlanCard({ week, today, loadFailed }: { week: CalendarWeek | null; today: string; loadFailed: boolean }) {
  const title = 'על מה אני עובד בשבוע הקרוב';
  const [edit, setEdit] = useState<AllocationEdit | null>(null);
  const [opening, setOpening] = useState(0);
  const now = useNow();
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
  const open = (day: string, r: PlanRow) => {
    setOpening((n) => n + 1);
    setEdit({ mode: 'edit', id: r.allocationId, title: r.title, day, start: r.start ?? '', minutes: r.minutes, note: r.note, outcome: r.outcome, makeup: r.makeup });
  };
  const pickOther = (r: PlanRow) => {
    setOpening((n) => n + 1);
    setEdit({ mode: 'makeup', id: r.allocationId, title: r.title });
  };
  // Today opens; later days start folded to their courses and hours, so the card stays short.
  const dayOf = (d: PlanDay) => (
    <li key={d.day}>
      <details open={d.day === today} className={`group ${TILE}`}>
        <summary className="pressable flex min-h-11 cursor-pointer list-none flex-col justify-center gap-1 rounded-2xl px-4 py-2.5 [&::-webkit-details-marker]:hidden">
          <h3 className="flex items-baseline justify-between gap-3 text-sm font-semibold">
            <span>
              {dayName(d.day)} <span className="tabular-nums">{shortDate(d.day)}</span>
              {d.day === today ? <span className="font-normal text-text-muted"> · היום</span> : null}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap tabular-nums text-text-muted">
              {d.marked ? `נלמדו ${formatHours(d.learnedMinutes).replace(' ש׳', '')} מתוך ${formatHours(d.shownMinutes)}` : `סה״כ ${formatHours(d.minutes)}`}
              <Icon name="chevronDown" className="size-4 transition-transform duration-200 group-open:rotate-180" />
            </span>
          </h3>
          <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-text-muted group-open:hidden">
            {d.courses.map((c) => (
              <span key={c.name} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full" style={{ backgroundColor: c.color ?? 'var(--color-accent)' }} />
                <bdi>{c.name}</bdi>
                <span className="shrink-0 whitespace-nowrap tabular-nums">· {formatHours(c.minutes)}</span>
              </span>
            ))}
          </span>
        </summary>
        <div className="flex flex-col gap-2 px-4 pb-3">
          {d.courses.map((c) => (
            <div key={c.name} className="border-s-[3px] ps-3" style={{ borderColor: c.color ?? 'var(--color-accent)' }}>
              <p className="flex items-baseline justify-between gap-3 text-sm font-medium">
                <bdi className="min-w-0">{c.name}</bdi>
                <span className="shrink-0 tabular-nums font-normal text-text-muted">{formatHours(c.minutes)}</span>
              </p>
              <ul className="flex flex-col">
                {c.rows.map((r) => (
                  <li key={r.id} className="flex flex-col">
                    <button
                      type="button"
                      onClick={() => open(d.day, r)}
                      className="pressable -mx-2 grid min-h-8 w-[calc(100%+1rem)] grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2 rounded-lg px-2 py-0.5 text-start text-sm hover:bg-fill"
                    >
                      <span className="tabular-nums text-text-muted">
                        {r.start && r.end ? <TimeRange start={r.start} end={r.end} /> : `ללא שעה · ${formatHours(r.minutes)}`}
                      </span>
                      {r.continued ? (
                        <span className="text-text-muted">המשך</span>
                      ) : (
                        <bdi className={`min-w-0 break-words ${r.outcome === 'missed' ? 'text-text-muted' : ''}`}>{r.task}</bdi>
                      )}
                      <span className="sr-only">
                        {r.continued ? ` · ${r.task}` : ''} · {r.outcome ? 'פרטים' : 'עריכה'}
                      </span>
                    </button>
                    {/* Beside the row's button, never inside it. */}
                    <StudyMark
                      item={{ id: r.allocationId, title: r.title, day: d.day, start: r.start, outcome: r.outcome, makeup: r.makeup }}
                      now={now}
                      today={today}
                      onPickOther={() => pickOther(r)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </details>
    </li>
  );

  return (
    <Card
      title={title}
      action={
        // The week of the last day shown: next week, except on Sunday when all seven days are this week.
        <Link href={`/calendar?week=${week.days[week.days.length - 1]}`} className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline underline-offset-4">
          {planLinkLabel(week.days[week.days.length - 1], today)}
        </Link>
      }
    >
      {plan.length === 0 ? (
        <p className="text-text-muted">עוד לא תכננת זמן למידה לשבוע הקרוב.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">{plan.map(dayOf)}</ul>
      )}
      <AllocationDialog key={`edit-${opening}`} edit={edit} onClose={() => setEdit(null)} targets={[]} />
    </Card>
  );
}
