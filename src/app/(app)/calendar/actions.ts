'use server';

import { revalidatePath } from 'next/cache';
import { fromMinutes, toMinutes, weekDays, type LocalSlot } from '@/domain/calendar';
import {
  parseAllocation,
  parseBlock,
  parseOccurrenceMove,
  type AllocationInput,
  type BlockInput,
} from '@/domain/calendar-input';
import { isUuid } from '@/domain/uuid';
import { blockSlots, findConflicts, type Conflict, type Moving } from '@/server/calendar/placement';
import { failure, refuse, saved, studentWrite, type Refusal, type WriteContext } from '@/server/write/student-write';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type { Conflict };

/** Why a calendar write did not save: the form's errors, what is in the way, or a failure. */
type CalendarFailure = { errors?: Record<string, string>; conflicts?: Conflict[]; failed?: boolean };
/** What every calendar action answers. */
export type CalendarResult = { ok: true; id?: string } | ({ ok: false } & CalendarFailure);

const EVENT = 'calendar.write';
/** What the screen gets when a write fails ("לא הצלחנו לשמור"). */
const FAILED: CalendarFailure = { failed: true };

/** A calendar change shows on the home page too (the week card). */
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
 * The refusal for slots that overlap something in the calendar (the screen then asks whether to
 * save anyway), or for a calendar that could not be read; null when the slots are free.
 */
async function taken(supabase: Client, op: string, slots: LocalSlot[], moving?: Moving): Promise<Refusal<CalendarFailure> | null> {
  const conflicts = await findConflicts(supabase, slots, moving);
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
      // The topic changes only when the form sends one, so an older page never erases it.
      return { id, ...parsed.value, noteSent: input.note !== undefined };
    },
    write: async ({ supabase }, { id: allocationId, day, durationMinutes, startTime, note, noteSent }) => {
      if (startTime && !force) {
        const slot = { date: day, start: startTime, end: fromMinutes(toMinutes(startTime) + durationMinutes) };
        const refusal = await taken(supabase, 'alloc.update', [slot], { allocationId });
        if (refusal) return refusal;
      }
      const res = await supabase
        .from('study_allocations')
        .update({ day, duration_minutes: durationMinutes, start_time: startTime, ...(noteSent ? { note } : {}) })
        .eq('id', allocationId)
        .select('id');
      return coded('alloc.update', res, { rowRequired: true });
    },
    refresh,
    failed: FAILED,
  });
}

/** Takes one study time out of the plan. */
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
        const refusal = await taken(supabase, 'block.create', blockSlots(b));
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

/** Deletes busy time; for a weekly block, the whole series (one occurrence goes with cancelOccurrence). */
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

/** One meeting of a class as the Yedion has it: its course and type, its day and its start. */
export type SessionMeeting = { courseId: string; sessionType: string; date: string; start: string };
/** `scope`: hide this one meeting, or its whole weekly series. */
export type HideSessionInput = SessionMeeting & { scope: 'one' | 'series' };

/** How a rule names the meeting: its weekly series (course, type, Jerusalem weekday and start) and its day. Null when it is not a meeting. */
function meetingRule(input: SessionMeeting) {
  const day = typeof input?.date === 'string' && DATE.test(input.date) ? Date.parse(`${input.date}T12:00:00Z`) : NaN;
  if (!isUuid(input?.courseId) || !SESSION_TYPES.includes(input.sessionType) || Number.isNaN(day) || typeof input.start !== 'string' || !TIME.test(input.start)) {
    return null;
  }
  return {
    rule: { course_id: input.courseId, session_type: input.sessionType, weekday: new Date(day).getUTCDay(), start_time: input.start },
    date: input.date,
  };
}

/** The student's rules of a weekly series, to take away. */
const rulesOf = (supabase: Client, rule: NonNullable<ReturnType<typeof meetingRule>>['rule']) =>
  supabase
    .from('session_hides')
    .delete()
    .eq('course_id', rule.course_id)
    .eq('session_type', rule.session_type)
    .eq('weekday', rule.weekday)
    .eq('start_time', rule.start_time);

/**
 * "הסר מהיומן": removes one meeting of a class, or every meeting of its weekly series (the same
 * course, type, weekday and start time). The sync owns the sessions themselves, so this writes a
 * rule of the student's own; `id` is the rule, for "בטל".
 */
export async function hideSession(input: HideSessionInput): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => {
      const which = meetingRule(input);
      if (!which || (input.scope !== 'one' && input.scope !== 'series')) return rejected('session.hide', 'input');
      return { rule: which.rule, onDate: input.scope === 'one' ? which.date : null };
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

      // The series covers its single meetings: one line in "הוסרו מהיומן", not many. One meeting's
      // removal takes the place of its move (not of its removal: a double click keeps the rule, and its id).
      const cleared = await (onDate === null ? rulesOf(supabase, rule).not('on_date', 'is', null) : rulesOf(supabase, rule).eq('on_date', onDate).not('new_date', 'is', null));
      const clearedCode = coded('session.hide', cleared);
      if (clearedCode) return clearedCode;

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

/**
 * A drag in the week grid: one meeting of a class moves in the student's calendar, within its own
 * week. The Yedion's hours are the sync's, so this too is a rule of the student's own; back in the
 * meeting's own place, the rule only goes. It saves over whatever is there: the student saw it.
 */
export async function moveSession(meeting: SessionMeeting, to: { date: string; start: string; end: string }): Promise<CalendarResult> {
  return studentWrite({
    event: EVENT,
    input: () => {
      const which = meetingRule(meeting);
      const slot = parseOccurrenceMove(to ?? ({} as never));
      if (!which || !slot.ok || weekDays(slot.value.date)[0] !== weekDays(which.date)[0]) return rejected('session.move', 'input');
      return { ...which, slot: slot.value };
    },
    write: async ({ supabase }, { rule, date, slot }) => {
      // A rule is added or taken back, never edited: the one this meeting had goes first.
      const cleared = coded('session.move', await rulesOf(supabase, rule).eq('on_date', date));
      if (cleared) return cleared;
      if (slot.date === date && slot.start === rule.start_time) return null;
      const code = coded(
        'session.move',
        await supabase.from('session_hides').insert({ ...rule, on_date: date, new_date: slot.date, new_start_time: slot.start, new_end_time: slot.end }),
      );
      // The rule it had is gone all the same, so the calendar is read again also when this failed.
      if (code) refresh();
      return code;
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
