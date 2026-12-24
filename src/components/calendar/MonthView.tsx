'use client';

import Link from 'next/link';
import { useState } from 'react';
import { TimeRange } from '@/components/ui/TimeRange';
import { addDays } from '@/domain/calendar';
import type { CalendarEvent, CalendarWeek, HiddenSession } from '@/domain/calendar-view';
import {
  CAL_DIM,
  CAL_HEAD,
  CAL_SURFACE,
  DAY_LETTERS,
  DAY_NAMES,
  dayName,
  EVENT_TONE,
  eventColor,
  eventLabel,
  eventTone,
  OutcomeIcon,
  outcomeWord,
  FlagIcon,
  HiddenSessions,
  Legend,
  MONTH_NAMES,
  shortDate,
  ViewSwitch,
  type CourseLegend,
} from './calendar-parts';

/** How many events a day cell lists before "ועוד N". */
const CELL_EVENTS = 3;
/** What a full day cell shows first: due dates and exams, then classes, study time and busy blocks. */
const RANK: Record<CalendarEvent['kind'], number> = { due: 0, exam: 0, session: 1, study: 2, block: 3 };
/** By rank, then by start. */
const byImportance = (a: CalendarEvent, b: CalendarEvent) => RANK[a.kind] - RANK[b.kind] || a.start.localeCompare(b.start);

const NAV = 'pressable inline-flex min-h-11 items-center rounded-[10px] px-3 font-medium text-accent hover:bg-fill aria-[current=page]:text-text-muted';
const monthHref = (month: string) => `/calendar?view=month&month=${month}`;
/** "2026-12-07" -> 7. */
const dayNumber = (day: string) => Number(day.slice(8));

/**
 * "יומן", a whole month: whole weeks from Sunday to Saturday, each day with its due dates, exams,
 * classes and study time in the course's color. A day opens its week, where things are edited.
 * A grid from lg; on a phone, a small grid with color dots and the chosen day in order.
 */
export function MonthView({
  month,
  data,
  today,
  legend,
  hidden,
  loadFailed,
}: {
  /** "YYYY-MM". */
  month: string;
  data: CalendarWeek;
  today: string;
  legend: CourseLegend[];
  /** Class sessions the student removed from the calendar. */
  hidden: HiddenSession[];
  loadFailed: boolean;
}) {
  const { days } = data;
  const inMonth = (day: string) => day.startsWith(month);
  const [selected, setSelected] = useState(inMonth(today) ? today : `${month}-01`);
  const eventsOf = (day: string) => data.events.filter((e) => e.date === day);
  const [y, m] = month.split('-').map(Number);
  const previous = addDays(`${month}-01`, -1).slice(0, 7);
  const next = addDays(`${month}-28`, 4).slice(0, 7);
  const isThisMonth = inMonth(today);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-page">יומן</h1>
          <p className="text-card tabular-nums">
            {MONTH_NAMES[m - 1]} {y}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ViewSwitch view="month" weekHref={isThisMonth ? '/calendar' : `/calendar?week=${month}-01`} monthHref={monthHref(month)} />
          <nav aria-label="מעבר בין חודשים" className="flex items-center gap-1">
            <Link href={monthHref(previous)} className={NAV}>
              החודש הקודם
            </Link>
            <Link href={monthHref(today.slice(0, 7))} aria-current={isThisMonth ? 'page' : undefined} className={NAV}>
              החודש
            </Link>
            <Link href={monthHref(next)} className={NAV}>
              החודש הבא
            </Link>
          </nav>
        </div>
      </header>

      {loadFailed ? (
        <p role="alert" className="text-danger">
          לא הצלחנו לטעון את כל היומן. נסה לרענן את הדף.
        </p>
      ) : null}

      <Legend courses={legend} />
      <HiddenSessions items={hidden} />

      {/* Phone: the month as a small grid, then the chosen day. */}
      <section aria-label="החודש לפי יום" className="flex flex-col gap-3 lg:hidden">
        <div className={`material p-2 ${CAL_SURFACE}`}>
          <div aria-hidden="true" className="grid grid-cols-7 pb-1 text-center text-sm font-medium text-text-muted">
            {DAY_LETTERS.map((letter) => (
              <span key={letter}>{letter}</span>
            ))}
          </div>
          <div role="group" aria-label="בחר יום" className="grid grid-cols-7 gap-1">
            {days.map((d) => {
              const events = eventsOf(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === selected}
                  aria-label={`${dayName(d)} ${shortDate(d)}, ${events.length === 0 ? 'אין אירועים' : `${events.length} אירועים`}`}
                  onClick={() => setSelected(d)}
                  className={`pressable flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg text-sm tabular-nums aria-pressed:bg-accent aria-pressed:text-on-accent ${inMonth(d) ? '' : 'text-text-muted'}`}
                >
                  <span className={d === today ? 'font-bold underline underline-offset-2' : ''}>{dayNumber(d)}</span>
                  <span aria-hidden="true" className="flex h-2 items-center gap-0.5">
                    {[...events]
                      .sort(byImportance)
                      .slice(0, 3)
                      .map((e) => (
                        <span
                          key={e.id}
                          className="inline-block size-1.5 rounded-full ring-1 ring-white"
                          style={{ backgroundColor: e.kind === 'exam' ? 'var(--color-warning)' : (e.color ?? 'var(--color-control-border)') }}
                        />
                      ))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className={`material flex flex-col gap-3 p-4 ${CAL_SURFACE}`}>
          <h2 className="text-card">
            {dayName(selected)} {shortDate(selected)}
            {selected === today ? <span className="text-text-muted"> · היום</span> : null}
          </h2>
          {eventsOf(selected).length === 0 ? (
            <p className="text-text-muted">אין אירועים ביום הזה.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {eventsOf(selected).map((e) => (
                <li key={e.id} className={`flex items-start gap-3 rounded-lg px-2.5 py-2 ${EVENT_TONE[e.kind]}`} style={eventColor(e.color)}>
                  {e.allDay ? (
                    <span className="w-24 shrink-0 pt-0.5 text-sm text-text-muted">כל היום</span>
                  ) : (
                    <span className="w-24 shrink-0 pt-0.5 text-sm tabular-nums text-text-muted">
                      {e.kind === 'due' ? e.start : <TimeRange start={e.start} end={e.end} />}
                    </span>
                  )}
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    {e.kind === 'due' ? <FlagIcon className="mt-1 size-4 text-[color:var(--ev)]" /> : null}
                    <div className="flex flex-col">
                      <span className={e.done ? 'font-medium text-text-muted line-through' : 'font-medium'}>
                        <bdi>{e.title}</bdi>
                      </span>
                      <span className="text-sm text-text-muted">
                        {e.meta}
                        {e.done ? ' · בוצע' : ''}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Link href={`/calendar?week=${selected}`} className="inline-flex min-h-11 items-center self-start font-medium text-accent underline underline-offset-4">
            לשבוע של היום הזה
          </Link>
        </div>
      </section>

      {/* Desktop: the month grid. */}
      <section aria-label="היומן החודשי" className={`material hidden overflow-hidden p-0 lg:block ${CAL_SURFACE}`}>
        <div aria-hidden="true" className={`grid grid-cols-7 ${CAL_HEAD}`}>
          {DAY_NAMES.map((name) => (
            <div key={name} className="border-s border-white/25 p-2 text-sm font-semibold first:border-s-0">
              {name}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d, i) => {
            const events = [...eventsOf(d)].sort(byImportance);
            const shown = events.slice(0, CELL_EVENTS);
            const more = events.length - shown.length;
            return (
              <div
                key={d}
                data-day={d}
                className={`flex min-h-32 flex-col gap-1 border-separator p-1.5 ${i % 7 === 0 ? '' : 'border-s'} ${i >= 7 ? 'border-t' : ''} ${d === today ? 'bg-white' : inMonth(d) ? '' : CAL_DIM}`}
              >
                <Link
                  href={`/calendar?week=${d}`}
                  aria-label={`${dayName(d)} ${shortDate(d)}, לשבוע הזה`}
                  className={`pressable inline-flex size-8 items-center justify-center self-start rounded-full text-sm tabular-nums hover:bg-fill ${d === today ? 'bg-accent font-bold text-on-accent hover:bg-accent' : inMonth(d) ? 'font-semibold' : 'text-text-muted'}`}
                >
                  {dayNumber(d)}
                </Link>
                {shown.length > 0 ? (
                  <ul aria-label={`${dayName(d)} ${shortDate(d)}`} className="flex flex-col gap-1">
                    {shown.map((e) => (
                      <li
                        key={e.id}
                        aria-label={eventLabel(e)}
                        title={outcomeWord(e.outcome) ?? undefined}
                        className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs leading-tight ${eventTone(e)}`}
                        style={eventColor(e.color)}
                      >
                        {e.kind === 'due' ? <FlagIcon className="size-3 text-[color:var(--ev)]" /> : null}
                        <OutcomeIcon outcome={e.outcome} />
                        {/* The flag already says "due"; the hour is in the label and in the week view. */}
                        {e.kind === 'due' ? null : <span className="shrink-0 tabular-nums text-text-muted">{e.start}</span>}
                        <span className={`truncate ${e.done ? 'text-text-muted line-through' : 'font-medium'}`}>
                          <bdi>{e.title}</bdi>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {more > 0 ? <p className="px-1 text-xs text-text-muted">ועוד {more}</p> : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
