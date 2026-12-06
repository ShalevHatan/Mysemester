'use server';

import { revalidatePath } from 'next/cache';
import { addDays, findOverlaps, fromMinutes, toMinutes, type LocalSlot } from '@/domain/calendar';
import {
  parseAllocation,
  parseBlock,
  parseOccurrenceMove,
  type AllocationInput,
  type BlockInput,
} from '@/domain/calendar-input';
import { busyEvents, calendarWeek } from '@/domain/calendar-view';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { isUuid } from '@/domain/uuid';
import { loadCalendarInput } from '@/server/calendar/load-week';
import { failure, refuse, saved, studentWrite, type Refusal, type WriteContext } from '@/server/write/student-write';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** One conflicting event, in words: what it is and when. */
export type Conflict = { title: string; meta: string; date: string; start: string; end: string };

/** Why a calendar write did not save: the form's errors, what is in the way, or a failure. */
type CalendarFailure = { errors?: Record<string, string>; conflicts?: Conflict[]; failed?: boolean };
export type CalendarResult = { ok: true; id?: string } | ({ ok: false } & CalendarFailure);

/** Weekly series checked for overlaps (a semester and a bit). */
const MAX_CHECKED_WEEKS = 26;

const EVENT = 'calendar.write';
/** What the screen gets when a write fails ("לא הצלחנו לשמור"). */
const FAILED: CalendarFailure = { failed: true };

function refresh() {
  revalidatePath('/calendar');
  revalidatePath('/');
}

/** A refusal that is logged as `op:code` and answered as a failure. */
const rejected = (op: string, code: string) => refuse(FAILED, `${op}:${code}`);

/** The log code of a database failure, `op:` and the database's own code; null when it saved. */
function coded(op: string, res: Parameters<typeof failure>[0], opts: Parameters<typeof failure>[1] = {}): string | null {
  const code = failure(res, { ...opts, dbCode: true });
  return code === null ? null : `${op}:${code}`;
}

type Client = WriteContext['supabase'];

/**
 * Busy events that overlap any of the slots (study time, blocks, sessions and exams). `skip`
 * leaves out the item being edited (an allocation id, or a block's own occurrences).
 */
async function conflictsFor(
  supabase: Client,
  slots: LocalSlot[],
  skip: { allocationId?: string; blockId?: string; occurrence?: { blockId: string; originalDate: string } } = {},
): Promise<Conflict[] | null> {
  if (slots.length === 0) return [];
  const days = slots.map((s) => s.date).sort();
  const from = days[0];
  const to = days[days.length - 1];
  const { input, failed } = await loadCalendarInput(supabase, from, to);
  if (failed) return null;
  const all = Array.from({ length: Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1 }, (_, i) => addDays(from, i));
  const events = busyEvents(calendarWeek(input, all, jerusalemDay(new Date()))).filter(
    (e) =>
      !(skip.allocationId && e.allocationId === skip.allocationId) &&
      !(skip.blockId && e.blockId === skip.blockId) &&
      !(skip.occurrence && e.blockId === skip.occurrence.blockId && e.originalDate === skip.occurrence.originalDate),
  );
  const out: Conflict[] = [];
  for (const slot of slots) {
    for (const e of findOverlaps(slot, events)) out.push({ title: e.title, meta: e.meta, date: e.date, start: e.start, end: e.end });
  }
  return out;
}

/**
 * The refusal for slots that overlap something in the calendar (the screen then asks whether to
 * save anyway), or for a calendar that could not be read; null when the slots are free.
 */
async function taken(supabase: Client, op: string, slots: LocalSlot[], skip?: Parameters<typeof conflictsFor>[2]): Promise<Refusal<CalendarFailure> | null> {
  const conflicts = await conflictsFor(supabase, slots, skip);
  if (conflicts === null) return rejected(op, 'load');
  return conflicts.length > 0 ? refuse({ conflicts }) : null;
}

// Study time ---------------------------------------------------------------------------

/** "קבע זמן למידה". A timed session that overlaps something is saved only with `force`. */
export async function createAllocation(input: AllocationInput, clientRequestId: string, force = false): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => {
      const parsed = parseAllocation(input);
      if (!parsed.ok) return refuse({ errors: parsed.errors });
      if (!isUuid(clientRequestId)) return rejected('alloc.create', 'request_id');
      return { ...parsed.value, requestId: clientRequestId };
    },
    write: async ({ supabase }, { target, day, durationMinutes, startTime, kind, note, requestId }) => {
      if (startTime && !force) {
        const slot = { date: day, start: startTime, end: fromMinutes(toMinutes(startTime) + durationMinutes) };
        const refusal = await taken(supabase, 'alloc.create', [slot]);
        if (refusal) return refusal;
      }
      const res = await supabase.from('study_allocations').insert({
        course_id: target.kind === 'course' ? target.id : null,
        assignment_id: target.kind === 'assignment' ? target.id : null,
        practice_sheet_id: target.kind === 'sheet' ? target.id : null,
        day,
        duration_minutes: durationMinutes,
        start_time: startTime,
        kind,
        ...(note ? { note } : {}),
        client_request_id: requestId,
      });
      // A repeated request (same client_request_id) already saved it.
      return coded('alloc.create', res, { repeatOk: true });
    },
    refresh,
    failed: FAILED,
  });
}

/** Moves a session to another day, resizes it, or sets or clears its time. The target stays. */
export async function updateAllocation(
  id: string,
  input: Omit<AllocationInput, 'targetKind' | 'targetId'>,
  force = false,
): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => {
      if (!isUuid(id)) return rejected('alloc.update', 'id');
      // The target is fixed; validate the rest with a placeholder target.
      const parsed = parseAllocation({ ...input, targetKind: 'course', targetId: id });
      if (!parsed.ok) return refuse({ errors: parsed.errors });
      return { id, ...parsed.value };
    },
    write: async ({ supabase }, { id: allocationId, day, durationMinutes, startTime }) => {
      if (startTime && !force) {
        const slot = { date: day, start: startTime, end: fromMinutes(toMinutes(startTime) + durationMinutes) };
        const refusal = await taken(supabase, 'alloc.update', [slot], { allocationId });
        if (refusal) return refusal;
      }
      const res = await supabase
        .from('study_allocations')
        .update({ day, duration_minutes: durationMinutes, start_time: startTime })
        .eq('id', allocationId)
        .select('id');
      return coded('alloc.update', res, { rowRequired: true });
    },
    refresh,
    failed: FAILED,
  });
}

export async function deleteAllocation(id: string): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => (isUuid(id) ? id : rejected('alloc.delete', 'id')),
    write: async ({ supabase }, allocationId) => coded('alloc.delete', await supabase.from('study_allocations').delete().eq('id', allocationId)),
    refresh,
    failed: FAILED,
  });
}

// Busy blocks ----------------------------------------------------------------------------

type ExceptionValues = { cancelled: boolean; new_date: string | null; new_start_time: string | null; new_end_time: string | null };

/**
 * Sets the exception for one occurrence. Not an upsert: on conflict PostgREST would also update
 * block_id and original_date, which the student may set only when creating the row.
 */
async function saveException(supabase: Client, blockId: string, originalDate: string, values: ExceptionValues) {
  const existing = await supabase
    .from('unavailable_exceptions')
    .select('id')
    .eq('block_id', blockId)
    .eq('original_date', originalDate)
    .maybeSingle();
  if (existing.error) return existing.error;
  if (existing.data) {
    const { error } = await supabase.from('unavailable_exceptions').update(values).eq('id', existing.data.id);
    return error;
  }
  const { error } = await supabase.from('unavailable_exceptions').insert({ block_id: blockId, original_date: originalDate, ...values });
  return error;
}

function seriesSlots(b: { date: string; start: string; end: string; repeatsWeekly: boolean; repeatUntil: string | null }): LocalSlot[] {
  const slots: LocalSlot[] = [];
  for (let i = 0, d = b.date; i < (b.repeatsWeekly ? MAX_CHECKED_WEEKS : 1); i++, d = addDays(d, 7)) {
    if (b.repeatUntil && d > b.repeatUntil) break;
    slots.push({ date: d, start: b.start, end: b.end });
  }
  return slots;
}

/** One occurrence of a block: the block's id and the day the occurrence was first on. */
const occurrence = (blockId: string, originalDate: string) =>
  isUuid(blockId) && typeof originalDate === 'string' && DATE.test(originalDate) ? { blockId, originalDate } : null;

/** "חסום זמן אישי": once, or weekly until a date. Overlaps are saved only with `force`. */
export async function createBlock(input: BlockInput, clientRequestId: string, force = false): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => {
      const parsed = parseBlock(input);
      if (!parsed.ok) return refuse({ errors: parsed.errors });
      if (!isUuid(clientRequestId)) return rejected('block.create', 'request_id');
      return { block: parsed.value, requestId: clientRequestId };
    },
    write: async ({ supabase }, { block: b, requestId }) => {
      if (!force) {
        const refusal = await taken(supabase, 'block.create', seriesSlots(b));
        if (refusal) return refusal;
      }
      const res = await supabase.from('unavailable_blocks').insert({
        title: b.title,
        start_date: b.date,
        start_time: b.start,
        end_time: b.end,
        repeats_weekly: b.repeatsWeekly,
        repeat_until: b.repeatUntil,
        client_request_id: requestId,
      });
      return coded('block.create', res, { repeatOk: true });
    },
    refresh,
    failed: FAILED,
  });
}

/** Moves one occurrence of a block (the rest of the series keeps its time). */
export async function moveOccurrence(
  blockId: string,
  originalDate: string,
  input: { date: string; start: string; end: string },
  force = false,
): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => {
      const which = occurrence(blockId, originalDate);
      if (!which) return rejected('occ.move', 'id');
      const parsed = parseOccurrenceMove(input);
      if (!parsed.ok) return refuse({ errors: parsed.errors });
      return { which, slot: parsed.value };
    },
    write: async ({ supabase }, { which, slot }) => {
      const block = await supabase.from('unavailable_blocks').select('repeats_weekly').eq('id', which.blockId).maybeSingle();
      if (block.error || !block.data) return 'occ.move:not_found';

      if (!force) {
        // The occurrence being moved is not a conflict with itself.
        const refusal = await taken(supabase, 'occ.move', [slot], { occurrence: which });
        if (refusal) return refusal;
      }

      if (!block.data.repeats_weekly) {
        // A one-time block simply moves.
        const res = await supabase
          .from('unavailable_blocks')
          .update({ start_date: slot.date, start_time: slot.start, end_time: slot.end })
          .eq('id', which.blockId);
        return coded('occ.move', res);
      }

      const error = await saveException(supabase, which.blockId, which.originalDate, {
        cancelled: false,
        new_date: slot.date,
        new_start_time: slot.start,
        new_end_time: slot.end,
      });
      return coded('occ.move', { error });
    },
    refresh,
    failed: FAILED,
  });
}

/** Cancels one occurrence of a weekly block (a one-time block is deleted instead). */
export async function cancelOccurrence(blockId: string, originalDate: string): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => occurrence(blockId, originalDate) ?? rejected('occ.cancel', 'id'),
    write: async ({ supabase }, which) => {
      const error = await saveException(supabase, which.blockId, which.originalDate, {
        cancelled: true,
        new_date: null,
        new_start_time: null,
        new_end_time: null,
      });
      return coded('occ.cancel', { error });
    },
    refresh,
    failed: FAILED,
  });
}

export async function deleteBlock(blockId: string): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => (isUuid(blockId) ? blockId : rejected('block.delete', 'id')),
    write: async ({ supabase }, id) => coded('block.delete', await supabase.from('unavailable_blocks').delete().eq('id', id)),
    refresh,
    failed: FAILED,
  });
}

// Class sessions from the Yedion --------------------------------------------------------------

const SESSION_TYPES = ['lecture', 'tutorial', 'unknown'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type HideSessionInput = { courseId: string; sessionType: string; date: string; start: string; scope: 'one' | 'series' };

/**
 * "הסר מהיומן": removes one meeting of a class, or every meeting of its weekly series (the same
 * course, type, weekday and start time). The sync owns the sessions themselves, so this writes a
 * rule of the student's own; `id` is the rule, for "בטל".
 */
export async function hideSession(input: HideSessionInput): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => {
      const day = typeof input?.date === 'string' && DATE.test(input.date) ? Date.parse(`${input.date}T12:00:00Z`) : NaN;
      if (
        !isUuid(input?.courseId) ||
        !SESSION_TYPES.includes(input.sessionType) ||
        Number.isNaN(day) ||
        typeof input.start !== 'string' ||
        !TIME.test(input.start) ||
        (input.scope !== 'one' && input.scope !== 'series')
      ) {
        return rejected('session.hide', 'input');
      }
      return {
        rule: { course_id: input.courseId, session_type: input.sessionType, weekday: new Date(day).getUTCDay(), start_time: input.start },
        onDate: input.scope === 'one' ? input.date : null,
      };
    },
    write: async ({ supabase }, { rule, onDate }) => {
      const same = () =>
        supabase
          .from('session_hides')
          .select('id')
          .eq('course_id', rule.course_id)
          .eq('session_type', rule.session_type)
          .eq('weekday', rule.weekday)
          .eq('start_time', rule.start_time);

      if (onDate === null) {
        // The series covers its single meetings: one line in "הוסרו מהיומן", not many.
        const cleared = await supabase
          .from('session_hides')
          .delete()
          .eq('course_id', rule.course_id)
          .eq('session_type', rule.session_type)
          .eq('weekday', rule.weekday)
          .eq('start_time', rule.start_time)
          .not('on_date', 'is', null);
        const code = coded('session.hide', cleared);
        if (code) return code;
      }

      const inserted = await supabase.from('session_hides').insert({ ...rule, on_date: onDate }).select('id').maybeSingle();
      const code = coded('session.hide', inserted, { repeatOk: true });
      if (code) return code;
      let id = inserted.data?.id;
      if (!id) {
        // Already removed (a double click): the rule that is there.
        const existing = await (onDate ? same().eq('on_date', onDate) : same().is('on_date', null)).maybeSingle();
        id = existing.data?.id;
      }
      return saved({ id });
    },
    refresh,
    failed: FAILED,
  });
}

/** "החזר": takes a removal back, and the meetings return to the calendar. */
export async function restoreSession(id: string): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => (isUuid(id) ? id : rejected('session.restore', 'id')),
    write: async ({ supabase }, ruleId) => coded('session.restore', await supabase.from('session_hides').delete().eq('id', ruleId)),
    refresh,
    failed: FAILED,
  });
}
