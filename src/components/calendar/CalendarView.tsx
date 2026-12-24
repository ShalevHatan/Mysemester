'use client';

import Link from 'next/link';
import { startTransition, useOptimistic, useState } from 'react';
import { moveOccurrence, moveSession, updateAllocation } from '@/app/(app)/calendar/actions';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { TimeRange } from '@/components/ui/TimeRange';
import { toast } from '@/components/ui/Toaster';
import { addDays, findOverlaps, formatHours, fromMinutes, toMinutes } from '@/domain/calendar';
import { busyEvents, type CalendarEvent, type CalendarWeek, type HiddenSession, type StudyTarget, type UntimedStudy } from '@/domain/calendar-view';
import { AllocationDialog, BlockDialog, OccurrenceDialog, SessionDialog, type AllocationEdit, type OccurrenceEdit, type SessionEdit } from './CalendarDialogs';
import { useSlotDrag, type SlotTarget } from './use-slot-drag';
import { CAL_HEAD, CAL_SURFACE, dayLetter, dayName, dueWord, EVENT_MISSED, EVENT_TONE, eventColor, eventLabel, eventTone, FlagIcon, HiddenSessions, KIND_LABEL, Legend, OutcomeIcon, outcomeWord, shortDate, ViewSwitch, type CourseLegend } from './calendar-parts';
import { useNow as useNowMs } from './use-now';

/** The visible hours of the week grid (events outside are clamped to its edges). */
const FIRST_HOUR = 6;
const LAST_HOUR = 24;
const HOUR_PX = 44;
/** Minutes from the top of the grid (06:00), kept inside it: an earlier time is drawn at the top. */
const gridMinutes = (time: string) => Math.min(Math.max(toMinutes(time), FIRST_HOUR * 60), LAST_HOUR * 60) - FIRST_HOUR * 60;

const GRID_PX = (LAST_HOUR - FIRST_HOUR) * HOUR_PX;
/** The shortest an event is drawn (one line of text, whole), and the minutes that height stands for when events are laid side by side. */
const MIN_EVENT_PX = 28;
const MIN_EVENT_MINUTES = Math.ceil((MIN_EVENT_PX / HOUR_PX) * 60);

/** The hour in Israel now ("14:05"), from the shared clock; null on the server, which has no "now" to agree on. */
const JERUSALEM_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const useNow = () => {
  const now = useNowMs();
  return now === null ? null : JERUSALEM_TIME.format(now);
};

/**
 * A one-time block's id follows its day, so a save that lands would redraw its button under a new key, and a
 * pointer that already holds the button would lose it. Its place in the list is by the block alone.
 */
const slotKey = (e: CalendarEvent) => (e.blockId !== undefined && !e.repeats ? `b:${e.blockId}` : e.id);

/**
 * The same study time, busy block or class meeting, before and after it moves. A one-time block is
 * known by its block alone: its id follows the day it is on.
 */
const sameEvent = (a: CalendarEvent, b: CalendarEvent) =>
  a.allocationId !== undefined
    ? a.allocationId === b.allocationId
    : a.blockId !== undefined
      ? a.blockId === b.blockId && (!a.repeats || a.originalDate === b.originalDate)
      : a.id === b.id;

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

/**
 * "יומן": the week (Sunday to Saturday) with class sessions and exams from the Yedion, busy
 * blocks, study time and due dates, and each day's planned study hours. Every course has its own
 * color. A grid from lg; on a phone, a day picker and the day's events in order.
 */
export function CalendarView({
  week,
  today,
  targets,
  legend,
  hidden,
  loadFailed,
}: {
  week: CalendarWeek;
  today: string;
  targets: StudyTarget[];
  legend: CourseLegend[];
  /** Class sessions the student removed from the calendar. */
  hidden: HiddenSession[];
  loadFailed: boolean;
}) {
  const { days } = week;
  const [selected, setSelected] = useState(days.includes(today) ? today : days[0]);
  const [allocation, setAllocation] = useState<AllocationEdit | null>(null);
  const [blockOpen, setBlockOpen] = useState<{ n: number; day: string } | null>(null);
  const [occurrence, setOccurrence] = useState<OccurrenceEdit | null>(null);
  const [session, setSession] = useState<SessionEdit | null>(null);
  const [opening, setOpening] = useState(0);

  // A dragged event shows in its new place while the save is on its way.
  const [events, moveOptimistic] = useOptimistic(week.events, (list, moved: CalendarEvent) =>
    list.map((e) => (sameEvent(e, moved) ? { ...e, date: moved.date, start: moved.start, end: moved.end } : e)),
  );

  const byDay = (day: string) => events.filter((e) => e.date === day);
  const untimedOf = (day: string) => week.untimed.filter((u) => u.day === day);
  /** A due date is a point in time, not hours of the day: it is listed at the top of its day, not on the hour grid. */
  const isDeadline = (e: CalendarEvent) => e.kind === 'due' || Boolean(e.allDay);
  const deadlinesOf = (day: string) => byDay(day).filter(isDeadline);
  const now = useNow();
  const weekTotal = days.reduce((s, d) => s + (week.totals[d] ?? 0), 0);

  const openNewAllocation = (day: string) => {
    setOpening((n) => n + 1);
    setAllocation({ mode: 'new', day });
  };
  const openEvent = (e: CalendarEvent) => {
    setOpening((n) => n + 1);
    if (e.kind === 'study' && e.allocationId) {
      setAllocation({ mode: 'edit', id: e.allocationId, title: e.title, day: e.date, start: e.start, minutes: toMinutes(e.end) - toMinutes(e.start), note: e.note ?? null, outcome: e.outcome ?? null, makeup: e.makeup ?? null });
    } else if (e.kind === 'block' && e.blockId && e.originalDate) {
      setOccurrence({ blockId: e.blockId, originalDate: e.originalDate, title: e.title, date: e.date, start: e.start, end: e.end, repeats: Boolean(e.repeats) });
    } else if (e.kind === 'session' && e.session) {
      setSession({ session: e.session, title: e.title, meta: e.meta, date: e.date, start: e.start, end: e.end });
    }
  };
  const openUntimed = (u: UntimedStudy) => {
    setOpening((n) => n + 1);
    setAllocation({ mode: 'edit', id: u.id, title: u.title, day: u.day, start: '', minutes: u.minutes, note: u.note, outcome: u.outcome, makeup: u.makeup });
  };
  const defaultDay = days.includes(today) ? (selected >= today ? selected : today) : selected;

  /** What a screen reader hears after the visible title and hours. */
  const eventRest = (e: CalendarEvent) => `, ${KIND_LABEL[e.kind]}, ${dayName(e.date)} ${shortDate(e.date)}. ${e.meta}`;
  const interactive = (e: CalendarEvent) => e.kind === 'study' || e.kind === 'block' || (e.kind === 'session' && Boolean(e.session));
  /**
   * What takes hours of the student's week moves: study time, busy blocks, and a class meeting (in
   * their calendar only, the Yedion keeps its own). An exam and a due date are set by others, and stay.
   */
  const draggable = (e: CalendarEvent) =>
    // Marked study time stays where it is until its mark is taken back.
    (e.kind === 'study' && Boolean(e.allocationId) && !e.outcome) || (e.kind === 'block' && Boolean(e.blockId && e.originalDate)) || (e.kind === 'session' && Boolean(e.session));

  /**
   * Saves a dragged event in its new place at once, also over something else (the student saw it
   * there): the toast names what it overlaps and offers "בטל", which moves it back.
   */
  const move = (e: CalendarEvent, to: SlotTarget, undo = false) => {
    const minutes = toMinutes(e.end) - toMinutes(e.start);
    const slot = { date: to.day, start: fromMinutes(to.start), end: fromMinutes(to.start + minutes) };
    const overlaps = findOverlaps(slot, busyEvents({ ...week, events }).filter((x) => !sameEvent(x, e)));
    startTransition(async () => {
      moveOptimistic({ ...e, ...slot });
      const saving = e.allocationId
        ? updateAllocation(e.allocationId, { day: slot.date, hours: String(Math.floor(minutes / 60)), minutes: String(minutes % 60), start: slot.start }, true)
        : e.session
          ? moveSession(e.session, slot)
          : moveOccurrence(e.blockId ?? '', e.originalDate ?? '', slot, true);
      // A save that throws (no network) is a failed save, not a broken page.
      const r = await saving.catch(() => ({ ok: false as const }));
      // Toasts of their own, not the move's: sonner closes a toast whose "בטל" was pressed, and one updated by id keeps its old button.
      if (!r.ok) toast.error('לא הצלחנו להזיז. נסה שוב.');
      else if (undo) toast('ההזזה בוטלה');
      else {
        const over = overlaps.length > 0 ? ` · חופף ל: ${overlaps[0].title}${overlaps.length > 1 ? ` ועוד ${overlaps.length - 1}` : ''}` : '';
        toast(`הועבר ליום ${dayName(slot.date)} ${slot.start}${over}`, {
          // A second move of the same event replaces the first one's toast, and its "בטל".
          id: `drag-${slotKey(e)}`,
          action: { label: 'בטל', onClick: () => move({ ...e, ...slot }, { day: e.date, start: toMinutes(e.start) }, true) },
        });
      }
    });
  };
  const { drag, bind, wasDrag } = useSlotDrag(
    // A busy block or a class cannot end at 24:00 (moving it accepts hours up to 23:59), so its last quarter hour is 23:45.
    { hourPx: HOUR_PX, first: FIRST_HOUR * 60, last: (e) => LAST_HOUR * 60 - (e.kind === 'study' ? 0 : 15) },
    move,
  );
  const ghost = drag?.e;

  /** One event in the phone's list of the day. */
  const phoneRow = (e: CalendarEvent) => (
    <li key={e.id} className={`flex items-start gap-3 rounded-lg px-2.5 py-2 ${eventTone(e)}`} style={eventColor(e.color)}>
      <span className="w-24 shrink-0 pt-0.5 text-sm tabular-nums text-text-muted">
        {e.allDay ? 'כל היום' : e.kind === 'due' ? e.start : <TimeRange start={e.start} end={e.end} />}
      </span>
      <div className="flex min-w-0 flex-1 items-start gap-2">
        {e.kind === 'due' ? <FlagIcon className="mt-1 size-4 text-[color:var(--ev)]" /> : null}
        {interactive(e) ? (
          <button type="button" onClick={() => openEvent(e)} className="pressable min-h-11 -my-2 flex flex-col items-start rounded-md text-start">
            <span className="font-medium">
              <bdi>{e.title}</bdi>
            </span>
            <span className="flex items-center gap-1 text-sm text-text-muted">
              <OutcomeIcon outcome={e.outcome} className="size-4" />
              {e.meta}
            </span>
          </button>
        ) : (
          <div className="flex flex-col">
            <span className={e.done ? 'font-medium text-text-muted line-through' : 'font-medium'}>
              <bdi>{e.title}</bdi>
            </span>
            <span className="text-sm text-text-muted">
              {e.meta}
              {e.done ? ' · בוצע' : ''}
            </span>
          </div>
        )}
      </div>
    </li>
  );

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
          <ViewSwitch view="week" weekHref={`/calendar?week=${days[0]}`} monthHref={`/calendar?view=month&month=${days[3].slice(0, 7)}`} />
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
          <Button variant="primary" onClick={() => openNewAllocation(defaultDay)}>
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
            + זמן תפוס
          </Button>
        </div>
      </header>

      {loadFailed ? (
        <p role="alert" className="text-danger">
          לא הצלחנו לטעון את כל היומן. נסה לרענן את הדף.
        </p>
      ) : null}

      <Legend courses={legend} />
      <HiddenSessions items={hidden} />

      {/* Phone: a day picker and the day in order. */}
      <section aria-label="היומן לפי יום" className="flex flex-col gap-3 lg:hidden">
        <div role="group" aria-label="בחר יום" className="grid grid-cols-7 gap-1">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === selected}
              onClick={() => setSelected(d)}
              className={`pressable flex min-h-14 flex-col items-center justify-center rounded-lg text-sm tabular-nums aria-pressed:bg-accent aria-pressed:text-on-accent ${d === today ? 'ring-2 ring-inset ring-accent' : ''}`}
            >
              <span className="font-medium" aria-hidden="true">
                {dayLetter(d)}
              </span>
              <span className="sr-only">{dayName(d)}</span>
              <span className={d === today ? 'font-bold' : ''}>{shortDate(d)}</span>
            </button>
          ))}
        </div>
        <div className={`material flex flex-col gap-3 p-4 ${CAL_SURFACE}`}>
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
          {deadlinesOf(selected).length > 0 ? (
            <div className="flex flex-col gap-1">
              <h3 className="text-sm font-semibold">דדליינים</h3>
              <ul className="flex flex-col gap-1.5">{deadlinesOf(selected).map(phoneRow)}</ul>
            </div>
          ) : null}
          {byDay(selected).length === 0 ? (
            <p className="text-text-muted">אין אירועים ביום הזה.</p>
          ) : byDay(selected).some((e) => !isDeadline(e)) ? (
            <ul className="flex flex-col gap-1.5">{byDay(selected).filter((e) => !isDeadline(e)).map(phoneRow)}</ul>
          ) : null}
          <Button variant="ghost" className="self-start px-2 text-sm" onClick={() => openNewAllocation(selected)}>
            + זמן למידה ביום הזה
          </Button>
        </div>
      </section>

      {/* Desktop: the week grid. */}
      <section aria-label="היומן השבועי" className={`material hidden overflow-hidden p-0 lg:block ${CAL_SURFACE}`}>
        <div className={`grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] ${CAL_HEAD}`}>
          <div />
          {days.map((d) => (
            <div key={d} data-day={d} className={`flex flex-col gap-1 border-s border-white/25 p-2 ${d === today ? 'bg-accent-strong' : ''}`}>
              <div className="flex items-center justify-between gap-1">
                <h2 className="min-w-0 text-sm font-semibold">
                  {dayName(d)} <span className="tabular-nums">{shortDate(d)}</span>
                  {d === today ? <span className="font-bold"> · היום</span> : null}
                </h2>
                <button
                  type="button"
                  onClick={() => openNewAllocation(d)}
                  aria-label={`זמן למידה ביום ${dayName(d)} ${shortDate(d)}`}
                  title="קבע זמן למידה"
                  className="pressable -my-1 -me-1 inline-flex size-11 shrink-0 items-center justify-center rounded-md text-white hover:bg-white/15"
                >
                  <Icon name="plus" className="size-5" />
                </button>
              </div>
              <p className="text-xs tabular-nums">למידה: {formatHours(week.totals[d] ?? 0)}</p>
              {untimedOf(d).length > 0 ? (
                <div className="flex flex-col gap-1">
                  <h3 className="sr-only">טרם נקבעה שעה</h3>
                  {untimedOf(d).map((u) => (
                    <UntimedChip key={u.id} item={u} compact onOpen={() => openUntimed(u)} />
                  ))}
                </div>
              ) : null}
              {deadlinesOf(d).length > 0 ? (
                <div className="flex flex-col gap-1">
                  <h3 className="text-xs font-semibold">דדליינים</h3>
                  <ul aria-label={`דדליינים, ${dayName(d)} ${shortDate(d)}`} className="flex flex-col gap-1">
                    {deadlinesOf(d).map((e) => (
                      <li
                        key={e.id}
                        aria-label={eventLabel(e)}
                        className={`flex flex-col rounded-md px-1.5 py-1 text-xs leading-tight text-foreground ${EVENT_TONE.due}`}
                        style={eventColor(e.color)}
                      >
                        <span className="flex items-center gap-1 font-semibold text-[color:var(--ev)]">
                          <FlagIcon />
                          <span className="truncate">
                            {dueWord(e)} {e.allDay ? null : <span className="tabular-nums">{e.start}</span>}
                          </span>
                        </span>
                        <span className={`truncate ${e.done ? 'text-text-muted line-through' : 'font-medium'}`}>
                          <bdi>{e.title}</bdi>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]">
          <div className="relative" style={{ height: GRID_PX }} aria-hidden="true">
            {Array.from({ length: LAST_HOUR - FIRST_HOUR }, (_, i) => (
              <span key={i} className="absolute inset-x-0 -translate-y-1/2 pe-2 text-end text-xs tabular-nums text-text-muted" style={{ top: i * HOUR_PX }}>
                {i === 0 ? '' : `${FIRST_HOUR + i}:00`}
              </span>
            ))}
          </div>
          {days.map((d) => {
            const timed = byDay(d).filter((e) => e.kind !== 'due');
            // An event too short for its drawn height (an exam at 09:00–09:00) still takes a lane of its own next to what follows it.
            const layout = lanes(timed.map((e) => ({ ...e, end: fromMinutes(Math.min(Math.max(toMinutes(e.end), toMinutes(e.start) + MIN_EVENT_MINUTES), 24 * 60)) })));
            const nowTop = d === today && now !== null && toMinutes(now) >= FIRST_HOUR * 60 ? (gridMinutes(now) / 60) * HOUR_PX : null;
            return (
              <div
                key={d}
                data-col={d}
                className={`relative border-s border-separator bg-[repeating-linear-gradient(to_bottom,transparent_0_43px,var(--color-separator)_43px_44px)] ${d === today ? 'bg-white/80 shadow-[inset_2px_0_0_var(--color-accent),inset_-2px_0_0_var(--color-accent)]' : ''}`}
                style={{ height: GRID_PX }}
              >
                <ul aria-label={`${dayName(d)} ${shortDate(d)}`}>
                  {timed.map((e) => {
                    const height = Math.max(((gridMinutes(e.end) - gridMinutes(e.start)) / 60) * HOUR_PX, MIN_EVENT_PX);
                    // The last event of the day stays inside the grid.
                    const top = Math.min((gridMinutes(e.start) / 60) * HOUR_PX, GRID_PX - height);
                    // A point in time (an exam at 09:00–09:00) shows its one hour next to its title.
                    const instant = e.start === e.end;
                    const l = layout.get(e.id) ?? { lane: 0, of: 1 };
                    const width = 100 / Math.max(l.of, 1);
                    const body = (
                      <>
                        <span className={`truncate font-medium ${instant ? 'min-w-0' : 'block'}`}>
                          {e.outcome ? <OutcomeIcon outcome={e.outcome} className="me-1 inline size-3 align-[-1px]" /> : null}
                          <bdi>{e.title}</bdi>
                        </span>
                        {/* The mark in words where there is room; always in the spoken name (the event's meta). */}
                        {e.outcome && height >= 56 ? (
                          <span aria-hidden="true" className="block truncate">
                            {outcomeWord(e.outcome)}
                          </span>
                        ) : null}
                        {/* The name is the visible text plus the rest for screen readers (no aria-label, so they always match). */}
                        <span className={instant ? 'shrink-0' : height >= 40 ? 'block truncate' : 'sr-only'}>
                          {' '}
                          {instant ? (
                            <span dir="ltr" className="tabular-nums">
                              {e.start}
                            </span>
                          ) : (
                            <TimeRange start={e.start} end={e.end} />
                          )}
                        </span>
                        <span className="sr-only">{eventRest(e)}</span>
                      </>
                    );
                    const box = `absolute overflow-hidden rounded-md px-1.5 py-1 text-start text-xs leading-tight ${instant ? 'flex items-center gap-1' : ''} ${eventTone(e)}`;
                    const style = {
                      ...eventColor(e.color),
                      top,
                      height,
                      insetInlineStart: `calc(${l.lane * width}% + 2px)`,
                      width: `calc(${width}% - 4px)`,
                    };
                    return (
                      <li key={slotKey(e)}>
                        {interactive(e) ? (
                          <button
                            type="button"
                            onClick={(ev) => {
                              if (!wasDrag(ev)) openEvent(e);
                            }}
                            {...(draggable(e) ? bind(e) : {})}
                            className={`pressable ${box} hover:shadow-sm ${draggable(e) ? 'cursor-grab select-none active:cursor-grabbing' : ''} ${drag && sameEvent(e, drag.e) ? 'opacity-40' : ''}`}
                            style={style}
                          >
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
                </ul>
                {nowTop !== null ? (
                  <div aria-hidden="true" data-now className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-danger" style={{ top: nowTop }}>
                    <span className="absolute -top-[5px] start-0 size-2 rounded-full bg-danger" />
                  </div>
                ) : null}
                {/* Where the dragged event would land, with its new hours. */}
                {ghost && drag?.day === d ? (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-0.5 z-10 overflow-hidden rounded-md px-1.5 py-1 text-xs leading-tight shadow-md ${EVENT_TONE[ghost.kind]}`}
                    style={{
                      ...eventColor(ghost.color),
                      top: (gridMinutes(fromMinutes(drag.start)) / 60) * HOUR_PX,
                      height: Math.max(((toMinutes(ghost.end) - toMinutes(ghost.start)) / 60) * HOUR_PX, MIN_EVENT_PX),
                    }}
                  >
                    <span className="block truncate font-medium">
                      <bdi>{ghost.title}</bdi>
                    </span>
                    <TimeRange start={fromMinutes(drag.start)} end={fromMinutes(drag.start + toMinutes(ghost.end) - toMinutes(ghost.start))} />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <AllocationDialog key={`a${opening}`} edit={allocation} onClose={() => setAllocation(null)} targets={targets} />
      <BlockDialog key={`b${blockOpen?.n ?? 0}`} open={blockOpen !== null} day={blockOpen?.day ?? defaultDay} onClose={() => setBlockOpen(null)} />
      <OccurrenceDialog key={`o${opening}`} edit={occurrence} onClose={() => setOccurrence(null)} />
      <SessionDialog key={`s${opening}`} edit={session} onClose={() => setSession(null)} />
    </div>
  );
}

/** Study time with no hour, as a button under its day. */
function UntimedChip({ item, onOpen, compact = false }: { item: UntimedStudy; onOpen: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`pressable flex w-full items-center gap-1.5 rounded-md text-start ${item.outcome === 'missed' ? EVENT_MISSED : `text-foreground ${EVENT_TONE.study}`} ${compact ? 'min-h-11 px-1.5 text-xs' : 'min-h-11 px-3 text-sm'}`}
      style={eventColor(item.color ?? 'var(--color-accent)')}
    >
      <OutcomeIcon outcome={item.outcome} />
      <span className="min-w-0 flex-1 truncate">
        <bdi>{item.title}</bdi>
      </span>
      <span className="shrink-0 tabular-nums text-text-muted">{formatHours(item.minutes)}</span>
      <span className="sr-only">
        , טרם נקבעה שעה{item.outcome ? `, ${outcomeWord(item.outcome)}` : ''}
      </span>
    </button>
  );
}
