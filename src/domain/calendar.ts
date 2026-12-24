import { zonedLocalToUtc } from '@/ical/zoned-time';
import { daysBetween, weekStart } from './jerusalem-day';

/** A wall-clock time slot on a Jerusalem day. `end` may be "24:00" (until midnight). */
export type LocalSlot = { date: string; start: string; end: string };

/** Busy time as stored: one slot, or a weekly series from `start_date` until `repeat_until`. */
export type BlockRow = {
  id: string;
  title: string;
  start_date: string;
  start_time: string;
  end_time: string;
  repeats_weekly: boolean;
  repeat_until: string | null;
};

/** A change to one occurrence of a weekly block (named by `original_date`): cancelled, or moved to a new day and hours. */
export type ExceptionRow = {
  block_id: string;
  original_date: string;
  cancelled: boolean;
  new_date: string | null;
  new_start_time: string | null;
  new_end_time: string | null;
};

/** A block on one concrete day, after the exceptions were applied. */
export type Occurrence = LocalSlot & {
  blockId: string;
  title: string;
  /** The series date this occurrence belongs to (the exception key). */
  originalDate: string;
  /** Moved by an exception. */
  moved: boolean;
  repeats: boolean;
};

const DAY_MS = 86_400_000;

/** "16:00:00" or "16:00" -> "16:00". */
export function hhmm(time: string): string {
  return time.slice(0, 5);
}

/** "16:30" -> 990. "24:00" -> 1440. */
export function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** 990 -> "16:30". The reverse of toMinutes. */
export function fromMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** The day `n` days after `day` ("YYYY-MM-DD"; `n` may be negative). Counted in UTC, so a clock change never shifts it. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) + n * DAY_MS).toISOString().slice(0, 10);
}

/** `day` and the six days after it. */
export function nextDays(day: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(day, i));
}

/** Sunday..Saturday of the week that contains `day`. */
export function weekDays(day: string): string[] {
  const sunday = weekStart(day);
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
}

/** Whole weeks (Sunday..Saturday) that cover the month "YYYY-MM". */
export function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const first = weekStart(`${month}-01`);
  const lastOfMonth = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const last = addDays(weekStart(lastOfMonth), 6);
  return Array.from({ length: daysBetween(first, last) + 1 }, (_, i) => addDays(first, i));
}

/** The UTC instant of a Jerusalem wall-clock time. */
export function slotInstant(date: string, time: string): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const minutes = toMinutes(time);
  return zonedLocalToUtc({ y, mo, d, h: Math.floor(minutes / 60), mi: minutes % 60, s: 0 }, 'Asia/Jerusalem');
}

/** How far before the range an occurrence can start and still be moved into it. */
const MOVE_REACH_DAYS = 31;

/**
 * Occurrences of busy blocks between `from` and `to` (inclusive, Jerusalem days), in local
 * time: a weekly block repeats on its weekday until `repeat_until`; an exception cancels one
 * occurrence or moves it to a new slot (which may fall into the range from outside it).
 */
export function expandBlocks(blocks: BlockRow[], exceptions: ExceptionRow[], from: string, to: string): Occurrence[] {
  const byKey = new Map(exceptions.map((e) => [`${e.block_id}:${e.original_date}`, e]));
  const out: Occurrence[] = [];

  for (const b of blocks) {
    const scanFrom = addDays(from, -MOVE_REACH_DAYS);
    const scanTo = addDays(to, MOVE_REACH_DAYS);
    const last = b.repeats_weekly ? (b.repeat_until && b.repeat_until < scanTo ? b.repeat_until : scanTo) : b.start_date;
    // First series date on or after scanFrom.
    let date = b.start_date;
    if (b.repeats_weekly && date < scanFrom) date = addDays(date, Math.ceil(daysBetween(date, scanFrom) / 7) * 7);

    for (; date <= last; date = addDays(date, 7)) {
      const ex = byKey.get(`${b.id}:${date}`);
      if (ex?.cancelled) {
        if (!b.repeats_weekly) break;
        continue;
      }
      const moved = Boolean(ex && ex.new_date && ex.new_start_time && ex.new_end_time);
      const slot: LocalSlot = moved
        ? { date: ex!.new_date!, start: hhmm(ex!.new_start_time!), end: hhmm(ex!.new_end_time!) }
        : { date, start: hhmm(b.start_time), end: hhmm(b.end_time) };
      if (slot.date >= from && slot.date <= to) {
        out.push({ ...slot, blockId: b.id, title: b.title, originalDate: date, moved, repeats: b.repeats_weekly });
      }
      if (!b.repeats_weekly) break;
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.start.localeCompare(b.start) : a.date.localeCompare(b.date)));
}

/** Events on the candidate's day whose [start, end) ranges intersect it. Touching is not overlapping. */
export function findOverlaps<E extends LocalSlot & { id?: string }>(candidate: LocalSlot & { id?: string }, events: E[]): E[] {
  const s = toMinutes(candidate.start);
  const e = toMinutes(candidate.end);
  return events.filter(
    (ev) =>
      ev.date === candidate.date &&
      (candidate.id === undefined || ev.id !== candidate.id) &&
      toMinutes(ev.start) < e &&
      s < toMinutes(ev.end),
  );
}

/** A timed allocation's local slot, or null when it has no start time yet. */
export function allocationSlot(a: { day: string; start_time: string | null; duration_minutes: number }): LocalSlot | null {
  if (!a.start_time) return null;
  const start = toMinutes(hhmm(a.start_time));
  return { date: a.day, start: hhmm(a.start_time), end: fromMinutes(Math.min(start + a.duration_minutes, 1440)) };
}

/** Study time has started: its day and hour in Jerusalem have come. With no hour it starts with its day. */
export function hasStarted(a: { day: string; start: string | null }, now: Date): boolean {
  return now.getTime() >= slotInstant(a.day, a.start ?? '00:00').getTime();
}

/** Where a make-up for missed study time is offered. The same for every student. */
export const MAKEUP_EARLIEST_START = 8 * 60;
export const MAKEUP_LATEST_END = 22 * 60 + 30;
/** On a day with classes, the rest after the last one before more studying. */
export const MAKEUP_REST_AFTER_CLASS = 150;
export const MAKEUP_STEP = 15;
export const MAKEUP_MAX_SUGGESTIONS = 3;

/**
 * Free time for `minutes` of study: on each of `days` in turn, the earliest start (on a quarter
 * hour, from 08:00, ending by 22:30) that overlaps nothing in `busy`, and on a day with a class
 * (`lastClassEnd`, by day) only from two and a half hours after it. One slot a day, from the first
 * three days that have room. Touching a busy event is allowed, as in findOverlaps.
 */
export function freeSlots(days: string[], busy: LocalSlot[], lastClassEnd: Record<string, string>, minutes: number): LocalSlot[] {
  const out: LocalSlot[] = [];
  for (const date of days) {
    if (out.length === MAKEUP_MAX_SUGGESTIONS) break;
    const classEnd = lastClassEnd[date];
    const earliest = classEnd ? Math.max(MAKEUP_EARLIEST_START, toMinutes(classEnd) + MAKEUP_REST_AFTER_CLASS) : MAKEUP_EARLIEST_START;
    for (let start = Math.ceil(earliest / MAKEUP_STEP) * MAKEUP_STEP; start + minutes <= MAKEUP_LATEST_END; start += MAKEUP_STEP) {
      const slot = { date, start: fromMinutes(start), end: fromMinutes(start + minutes) };
      if (findOverlaps(slot, busy).length === 0) {
        out.push(slot);
        break;
      }
    }
  }
  return out;
}

const DRAG_STEP = 15;

/**
 * Where a slot dragged up or down by `deltaMinutes` starts, in minutes from midnight: on a quarter
 * hour and inside the grid's hours (`first` to `last`). A sideways drag keeps the start as it is.
 */
export function draggedStart(start: number, duration: number, deltaMinutes: number, first: number, last: number): number {
  if (Math.round(deltaMinutes / DRAG_STEP) === 0) return start;
  const snapped = Math.round((start + deltaMinutes) / DRAG_STEP) * DRAG_STEP;
  return Math.min(Math.max(snapped, first), last - duration);
}

/**
 * Minutes planned for `day` (timed or not). Past days show the plan as it was; today and
 * later leave out time planned for a target that is already done. Time marked "לא הספקתי" is out.
 */
export function dailyPlannedLoad(
  allocations: { day: string; duration_minutes: number; done: boolean; outcome?: string | null }[],
  day: string,
  today: string,
): number {
  return allocations
    // Missed time is never counted, on any day: its make-up is counted where it is.
    .filter((a) => a.day === day && a.outcome !== 'missed' && (day < today || !a.done))
    .reduce((sum, a) => sum + a.duration_minutes, 0);
}

/** "90" -> "שעה וחצי"-style text is not needed; hours with one decimal: 90 -> "1.5 ש׳". */
export function formatHours(minutes: number): string {
  if (minutes === 0) return '0 ש׳';
  const h = Math.round((minutes / 60) * 10) / 10;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} ש׳`;
}

/** "2026-12-05" -> "5.12.2026": day, month, year, the way a date is written in Israel. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${d}.${m}.${y}`;
}

/** A day and an optional hour in words: "חמישי 24.12, 14:15". */
export function slotText(day: string, start: string | null): string {
  const [, m, d] = day.split('-').map(Number);
  const name = DAY_NAMES[new Date(`${day}T12:00:00Z`).getUTCDay()];
  return `${name} ${d}.${m}${start ? `, ${start}` : ''}`;
}

/** A time range in words, for a screen reader: "מ־09:00 עד 10:30". One time when it has no length. */
export function spokenRange(start: string, end: string): string {
  return start === end ? start : `מ־${start} עד ${end}`;
}

/** The month ("YYYY-MM") `n` months after the month of `month`. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** The same day of the month `n` months away; the month's last day when it has no such day (31 January -> 28 February). */
export function shiftMonth(day: string, n: number): string {
  const month = addMonths(day.slice(0, 7), n);
  const last = Number(addDays(`${addMonths(month, 1)}-01`, -1).slice(8));
  return `${month}-${String(Math.min(Number(day.slice(8)), last)).padStart(2, '0')}`;
}

/** Hebrew names, counted from Sunday and from January. */
export const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

/** Every quarter of an hour of the day, "00:00".."23:45". */
export const QUARTER_HOURS: readonly string[] = Array.from({ length: 96 }, (_, i) => fromMinutes(i * 15));

/** The times a time list offers: the quarter hours, `extra` (e.g. "23:59"), and the current value when it is none of them. */
export function timeOptions(value: string, extra: readonly string[] = []): string[] {
  return [...new Set([...QUARTER_HOURS, ...extra, ...(value ? [value] : [])])].sort();
}
