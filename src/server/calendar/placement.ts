import 'server-only';
import { addDays, findOverlaps, type LocalSlot } from '@/domain/calendar';
import { busyEvents, calendarWeek } from '@/domain/calendar-view';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { loadCalendarInput } from '@/server/calendar/load-week';

type Client = Parameters<typeof loadCalendarInput>[0];

/** One conflicting event, in words: what it is and when. */
export type Conflict = { title: string; meta: string; date: string; start: string; end: string };

/** The thing being moved, which is never in its own way: a session of study time, or one meeting of a block. */
export type Moving = { allocationId?: string; occurrence?: { blockId: string; originalDate: string } };

/** Weekly series checked for overlaps (a semester and a bit). */
const MAX_CHECKED_WEEKS = 26;

/** The times a block takes: one, or one a week through its last day (26 weeks at most). */
export function blockSlots(b: { date: string; start: string; end: string; repeatsWeekly: boolean; repeatUntil: string | null }): LocalSlot[] {
  const slots: LocalSlot[] = [];
  for (let i = 0, d = b.date; i < (b.repeatsWeekly ? MAX_CHECKED_WEEKS : 1); i++, d = addDays(d, 7)) {
    if (b.repeatUntil && d > b.repeatUntil) break;
    slots.push({ date: d, start: b.start, end: b.end });
  }
  return slots;
}

/**
 * What is in the way of these times: the busy events of the student's calendar (study time,
 * blocks, class sessions and exams) that overlap any of them. Touching is not overlapping.
 * Null when the calendar could not be read.
 */
export async function findConflicts(supabase: Client, slots: LocalSlot[], moving: Moving = {}): Promise<Conflict[] | null> {
  if (slots.length === 0) return [];
  const days = slots.map((s) => s.date).sort();
  const from = days[0];
  const to = days[days.length - 1];
  const { input, failed } = await loadCalendarInput(supabase, from, to);
  if (failed) return null;
  const all = Array.from({ length: Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 }, (_, i) => addDays(from, i));
  const events = busyEvents(calendarWeek(input, all, jerusalemDay(new Date()))).filter(
    (e) =>
      !(moving.allocationId && e.allocationId === moving.allocationId) &&
      !(moving.occurrence && e.blockId === moving.occurrence.blockId && e.originalDate === moving.occurrence.originalDate),
  );
  const out: Conflict[] = [];
  for (const slot of slots) {
    for (const e of findOverlaps(slot, events)) out.push({ title: e.title, meta: e.meta, date: e.date, start: e.start, end: e.end });
  }
  return out;
}
