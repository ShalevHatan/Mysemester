'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { addDays, formatHours, toMinutes } from '@/domain/calendar';
import type { CalendarEvent, CalendarWeek, UntimedStudy } from '@/domain/calendar-view';
import { AllocationDialog, BlockDialog, OccurrenceDialog, type AllocationEdit, type OccurrenceEdit } from './CalendarDialogs';

export type StudyTarget = { kind: 'course' | 'assignment' | 'sheet'; id: string; label: string };

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const KIND_LABEL: Record<CalendarEvent['kind'], string> = {
  session: 'שיעור',
  exam: 'מבחן',
  block: 'חסימה',
  study: 'למידה',
  due: 'מועד',
};

/** The visible hours of the week grid (events outside are clamped to its edges). */
const FIRST_HOUR = 7;
const LAST_HOUR = 24;
const HOUR_PX = 44;
const gridMinutes = (time: string) => Math.min(Math.max(toMinutes(time), FIRST_HOUR * 60), LAST_HOUR * 60) - FIRST_HOUR * 60;

const shortDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${m}`;
};
const dayName = (day: string) => DAY_NAMES[new Date(`${day}T12:00:00Z`).getUTCDay()];
const dayLetter = (day: string) => DAY_LETTERS[new Date(`${day}T12:00:00Z`).getUTCDay()];
/** A time range read left to right ("08:30–10:30"), even inside RTL text. */
const Range = ({ from, to }: { from: string; to: string }) => (
  <span dir="ltr" className="tabular-nums">
    {from}–{to}
  </span>
);

/** Side-by-side lanes for overlapping timed events of one day. */
function lanes(events: CalendarEvent[]): Map<string, { lane: number; of: number }> {
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
  const out = new Map<string, { lane: number; of: number }>();
  let cluster: CalendarEvent[] = [];
  let clusterEnd = '';
  let laneEnds: string[] = [];
  const flush = () => {
    for (const e of cluster) out.set(e.id, { lane: out.get(e.id)!.lane, of: laneEnds.length });
    cluster = [];
    laneEnds = [];
  };
  for (const e of sorted) {
    if (cluster.length > 0 && e.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= e.start);
    if (lane === -1) lane = laneEnds.push(e.end) - 1;
    else laneEnds[lane] = e.end;
    out.set(e.id, { lane, of: 0 });
    cluster.push(e);
    clusterEnd = e.end > clusterEnd || cluster.length === 1 ? e.end : clusterEnd;
  }
  flush();
  return out;
}

const eventTone: Record<CalendarEvent['kind'], string> = {
  session: 'bg-white border-separator',
  exam: 'bg-warning-bg border-warning/40',
  block: 'bg-fill-strong border-control-border/40 bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(16,40,48,0.05)_6px_12px)]',
  study: 'bg-accent-bg border-accent/40',
  due: '',
};

/**
 * "יומן": the week (Sunday to Saturday) with class sessions and exams from the Yedion, busy
 * blocks, study time and due markers, and each day's planned study hours. A grid from lg; on a
 * phone, a day picker and the day's events in order.
 */
export function CalendarView({
  week,
  today,
  targets,
  loadFailed,
}: {
  week: CalendarWeek;
  today: string;
  targets: StudyTarget[];
  loadFailed: boolean;
}) {
  const { days } = week;
  const [selected, setSelected] = useState(days.includes(today) ? today : days[0]);
  const [allocation, setAllocation] = useState<AllocationEdit | null>(null);
  const [blockOpen, setBlockOpen] = useState<{ n: number; day: string } | null>(null);
  const [occurrence, setOccurrence] = useState<OccurrenceEdit | null>(null);
  const [opening, setOpening] = useState(0);

  const byDay = (day: string) => week.events.filter((e) => e.date === day);
  const untimedOf = (day: string) => week.untimed.filter((u) => u.day === day);
  const weekTotal = days.reduce((s, d) => s + (week.totals[d] ?? 0), 0);

  const openNewAllocation = (day: string) => {
    setOpening((n) => n + 1);
    setAllocation({ mode: 'new', day });
  };
  const openEvent = (e: CalendarEvent) => {
    setOpening((n) => n + 1);
    if (e.kind === 'study' && e.allocationId) {
      setAllocation({ mode: 'edit', id: e.allocationId, title: e.title, day: e.date, start: e.start, minutes: toMinutes(e.end) - toMinutes(e.start) });
    } else if (e.kind === 'block' && e.blockId && e.originalDate) {
      setOccurrence({ blockId: e.blockId, originalDate: e.originalDate, title: e.title, date: e.date, start: e.start, end: e.end, repeats: Boolean(e.repeats) });
    }
  };
  const openUntimed = (u: UntimedStudy) => {
    setOpening((n) => n + 1);
    setAllocation({ mode: 'edit', id: u.id, title: u.title, day: u.day, start: '', minutes: u.minutes });
  };
  const defaultDay = days.includes(today) ? (selected >= today ? selected : today) : selected;

  /** What a screen reader hears after the visible title and hours. */
  const eventRest = (e: CalendarEvent) => `, ${KIND_LABEL[e.kind]}, ${dayName(e.date)} ${shortDate(e.date)}. ${e.meta}`;
  // A due marker draws no text of its own beyond the title, so it carries a full label.
  const eventLabel = (e: CalendarEvent) =>
    e.kind === 'due'
      ? `${e.title}, ${e.meta}, ${dayName(e.date)} ${shortDate(e.date)} ${e.start}`
      : `${e.title} ${e.start}–${e.end}, ${KIND_LABEL[e.kind]}, ${dayName(e.date)} ${shortDate(e.date)}. ${e.meta}`;
  const interactive = (e: CalendarEvent) => e.kind === 'study' || e.kind === 'block';

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-page">יומן</h1>
          <p className="text-card tabular-nums">
            <span dir="ltr">
              {shortDate(days[0])}–{shortDate(days[6])}.{days[6].slice(0, 4)}
            </span>
            <span className="text-text-muted"> · למידה מתוכננת: {formatHours(weekTotal)}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="מעבר בין שבועות" className="flex items-center gap-1">
            <Link href={`/calendar?week=${addDays(days[0], -7)}`} className="pressable inline-flex min-h-11 items-center rounded-[10px] px-3 font-medium text-accent hover:bg-fill">
              השבוע הקודם
            </Link>
            <Link
              href="/calendar"
              aria-current={days.includes(today) ? 'page' : undefined}
              className="pressable inline-flex min-h-11 items-center rounded-[10px] px-3 font-medium text-accent hover:bg-fill aria-[current=page]:text-text-muted"
            >
              השבוע
            </Link>
            <Link href={`/calendar?week=${addDays(days[0], 7)}`} className="pressable inline-flex min-h-11 items-center rounded-[10px] px-3 font-medium text-accent hover:bg-fill">
              השבוע הבא
            </Link>
          </nav>
          <Button variant="primary" className="px-4" onClick={() => openNewAllocation(defaultDay)}>
            + זמן למידה
          </Button>
          <Button
            variant="secondary"
            className="px-4"
            onClick={() => {
              setOpening((n) => n + 1);
              setBlockOpen({ n: opening + 1, day: defaultDay });
            }}
          >
            + חסימה
          </Button>
        </div>
      </header>

      {loadFailed ? (
        <p role="alert" className="text-danger">
          לא הצלחנו לטעון את כל היומן. נסה לרענן את הדף.
        </p>
      ) : null}

      {/* Phone: a day picker and the day in order. */}
      <section aria-label="היומן לפי יום" className="flex flex-col gap-3 lg:hidden">
        <div role="group" aria-label="בחר יום" className="grid grid-cols-7 gap-1">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === selected}
              onClick={() => setSelected(d)}
              className="pressable flex min-h-14 flex-col items-center justify-center rounded-lg text-sm tabular-nums aria-pressed:bg-accent aria-pressed:text-white"
            >
              <span className="font-medium" aria-hidden="true">
                {dayLetter(d)}
              </span>
              <span className="sr-only">{dayName(d)}</span>
              <span className={d === today ? 'font-bold' : ''}>{shortDate(d)}</span>
            </button>
          ))}
        </div>
        <div className="material flex flex-col gap-3 p-4">
          <h2 className="text-card">
            {dayName(selected)} {shortDate(selected)}
            {selected === today ? <span className="text-text-muted"> · היום</span> : null}
          </h2>
          <p className="text-sm text-text-muted">למידה מתוכננת: {formatHours(week.totals[selected] ?? 0)}</p>
          {untimedOf(selected).length > 0 ? (
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold">טרם נקבעה שעה</h3>
              <ul className="flex flex-col gap-1">
                {untimedOf(selected).map((u) => (
                  <li key={u.id}>
                    <UntimedChip item={u} onOpen={() => openUntimed(u)} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {byDay(selected).length === 0 ? (
            <p className="text-text-muted">אין אירועים ביום הזה.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-separator">
              {byDay(selected).map((e) => (
                <li key={e.id} className="flex items-start gap-3 py-2">
                  <span className="w-24 shrink-0 pt-0.5 text-sm tabular-nums text-text-muted">{e.kind === 'due' ? e.start : <Range from={e.start} to={e.end} />}</span>
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span aria-hidden="true" className="mt-1.5 inline-block size-2.5 shrink-0 rounded-full" style={{ backgroundColor: e.color ?? 'var(--color-control-border)' }} />
                    {interactive(e) ? (
                      <button type="button" onClick={() => openEvent(e)} className="pressable min-h-11 -my-2 flex flex-col items-start rounded-md text-start">
                        <span className="font-medium">
                          <bdi>{e.title}</bdi>
                        </span>
                        <span className="text-sm text-text-muted">{e.meta}</span>
                      </button>
                    ) : (
                      <div className="flex flex-col">
                        <span className="font-medium">
                          <bdi>{e.title}</bdi>
                        </span>
                        <span className="text-sm text-text-muted">{e.meta}</span>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Button variant="ghost" className="self-start px-2 text-sm" onClick={() => openNewAllocation(selected)}>
            + זמן למידה ביום הזה
          </Button>
        </div>
      </section>

      {/* Desktop: the week grid. */}
      <section aria-label="היומן השבועי" className="material hidden overflow-hidden p-0 lg:block">
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] border-b border-separator">
          <div />
          {days.map((d) => (
            <div key={d} data-day={d} className={`flex flex-col gap-1 border-s border-separator p-2 ${d === today ? 'bg-accent-bg/60' : ''}`}>
              <div className="flex items-baseline justify-between gap-1">
                <h2 className="text-sm font-semibold">
                  {dayName(d)} <span className="tabular-nums">{shortDate(d)}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => openNewAllocation(d)}
                  aria-label={`זמן למידה ביום ${dayName(d)} ${shortDate(d)}`}
                  className="pressable inline-flex size-8 items-center justify-center rounded-md text-accent hover:bg-fill"
                >
                  <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none">
                    <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              <p className="text-xs tabular-nums text-text-muted">למידה: {formatHours(week.totals[d] ?? 0)}</p>
              {untimedOf(d).length > 0 ? (
                <div className="flex flex-col gap-1">
                  <h3 className="sr-only">טרם נקבעה שעה</h3>
                  {untimedOf(d).map((u) => (
                    <UntimedChip key={u.id} item={u} compact onOpen={() => openUntimed(u)} />
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
          <div className="relative" style={{ height: (LAST_HOUR - FIRST_HOUR) * HOUR_PX }} aria-hidden="true">
            {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => (
              <span key={i} className="absolute inset-x-0 -translate-y-1/2 pe-2 text-end text-xs tabular-nums text-text-muted" style={{ top: i * HOUR_PX }}>
                {i === 0 ? '' : `${FIRST_HOUR + i}:00`}
              </span>
            ))}
          </div>
          {days.map((d) => {
            const timed = byDay(d).filter((e) => e.kind !== 'due');
            const layout = lanes(timed);
            return (
              <div
                key={d}
                className={`relative border-s border-separator bg-[repeating-linear-gradient(to_bottom,transparent_0_43px,var(--color-separator)_43px_44px)] ${d === today ? 'bg-accent-bg/30' : ''}`}
                style={{ height: (LAST_HOUR - FIRST_HOUR) * HOUR_PX }}
              >
                <ul aria-label={`${dayName(d)} ${shortDate(d)}`}>
                  {timed.map((e) => {
                    const top = (gridMinutes(e.start) / 60) * HOUR_PX;
                    const height = Math.max(((gridMinutes(e.end) - gridMinutes(e.start)) / 60) * HOUR_PX, 22);
                    const l = layout.get(e.id) ?? { lane: 0, of: 1 };
                    const width = 100 / Math.max(l.of, 1);
                    const body = (
                      <>
                        <span className="flex items-center gap-1 font-medium">
                          {e.color ? <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full" style={{ backgroundColor: e.color }} /> : null}
                          <span className="truncate">
                            <bdi>{e.title}</bdi>
                          </span>
                        </span>
                        {/* The name is the visible text plus the rest for screen readers (no aria-label, so they always match). */}
                        <span className={height >= 40 ? 'block truncate text-text-muted' : 'sr-only'}>
                          {' '}
                          <Range from={e.start} to={e.end} />
                        </span>
                        <span className="sr-only">{eventRest(e)}</span>
                      </>
                    );
                    const box = `absolute overflow-hidden rounded-md border px-1.5 py-1 text-start text-xs leading-tight ${eventTone[e.kind]}`;
                    const style = {
                      top,
                      height,
                      insetInlineStart: `calc(${l.lane * width}% + 2px)`,
                      width: `calc(${width}% - 4px)`,
                    };
                    return (
                      <li key={e.id}>
                        {interactive(e) ? (
                          <button type="button" onClick={() => openEvent(e)} className={`pressable ${box} hover:shadow-sm`} style={style}>
                            {body}
                          </button>
                        ) : (
                          <div className={box} style={style}>
                            {body}
                          </div>
                        )}
                      </li>
                    );
                  })}
                  {byDay(d)
                    .filter((e) => e.kind === 'due')
                    .map((e) => (
                      <li
                        key={e.id}
                        aria-label={eventLabel(e)}
                        className="pointer-events-none absolute inset-x-0 flex items-center gap-1"
                        style={{ top: (gridMinutes(e.start) / 60) * HOUR_PX - 1 }}
                      >
                        <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-danger" />
                        <span aria-hidden="true" className="h-0.5 flex-1 bg-danger/70" />
                        <span aria-hidden="true" className="max-w-[70%] truncate rounded bg-white px-1 text-[11px] font-medium text-danger">
                          {e.title}
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <AllocationDialog key={`a${opening}`} edit={allocation} onClose={() => setAllocation(null)} targets={targets} />
      <BlockDialog key={`b${blockOpen?.n ?? 0}`} open={blockOpen !== null} day={blockOpen?.day ?? defaultDay} onClose={() => setBlockOpen(null)} />
      <OccurrenceDialog key={`o${opening}`} edit={occurrence} onClose={() => setOccurrence(null)} />
    </div>
  );
}

function UntimedChip({ item, onOpen, compact = false }: { item: UntimedStudy; onOpen: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`pressable flex w-full items-center gap-1.5 rounded-md border border-accent/30 bg-accent-bg text-start ${compact ? 'min-h-8 px-1.5 text-xs' : 'min-h-11 px-3 text-sm'}`}
    >
      <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full" style={{ backgroundColor: item.color ?? 'var(--color-accent)' }} />
      <span className="min-w-0 flex-1 truncate">
        <bdi>{item.title}</bdi>
      </span>
      <span className="shrink-0 tabular-nums text-text-muted">{formatHours(item.minutes)}</span>
      <span className="sr-only">, טרם נקבעה שעה</span>
    </button>
  );
}
