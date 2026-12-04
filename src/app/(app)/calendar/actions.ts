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
import { requireUser } from '@/server/auth/require-user';
import { loadCalendarInput } from '@/server/calendar/load-week';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** One conflicting event, in words: what it is and when. */
export type Conflict = { title: string; meta: string; date: string; start: string; end: string };

export type CalendarResult =
  | { ok: true; id?: string }
  | { ok: false; errors?: Record<string, string>; conflicts?: Conflict[]; failed?: boolean };

/** Weekly series checked for overlaps (a semester and a bit). */
const MAX_CHECKED_WEEKS = 26;

function done(): CalendarResult {
  revalidatePath('/calendar');
  revalidatePath('/');
  return { ok: true };
}

function fail(userId: string, op: string, code: string): CalendarResult {
  logEvent('calendar.write', { userId, status: 'error', code: `${op}:${code}` });
  return { ok: false, failed: true };
}

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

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

// Study time ---------------------------------------------------------------------------

/** "קבע זמן למידה". A timed session that overlaps something is saved only with `force`. */
export async function createAllocation(input: AllocationInput, clientRequestId: string, force = false): Promise<CalendarResult> {
  const claims = await requireUser();
  const parsed = parseAllocation(input);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  if (!isUuid(clientRequestId)) return fail(claims.sub, 'alloc.create', 'request_id');
  const { target, day, durationMinutes, startTime, kind, note } = parsed.value;
  const supabase = await createSupabaseServerClient();

  if (startTime && !force) {
    const slot = { date: day, start: startTime, end: fromMinutes(toMinutes(startTime) + durationMinutes) };
    const conflicts = await conflictsFor(supabase, [slot]);
    if (conflicts === null) return fail(claims.sub, 'alloc.create', 'load');
    if (conflicts.length > 0) return { ok: false, conflicts };
  }

  const { error } = await supabase.from('study_allocations').insert({
    course_id: target.kind === 'course' ? target.id : null,
    assignment_id: target.kind === 'assignment' ? target.id : null,
    practice_sheet_id: target.kind === 'sheet' ? target.id : null,
    day,
    duration_minutes: durationMinutes,
    start_time: startTime,
    kind,
    ...(note ? { note } : {}),
    client_request_id: clientRequestId,
  });
  // A repeated request (same client_request_id) already saved it.
  if (error && error.code !== '23505') return fail(claims.sub, 'alloc.create', error.code ?? 'db');
  return done();
}

/** Moves a session to another day, resizes it, or sets or clears its time. The target stays. */
export async function updateAllocation(
  id: string,
  input: Omit<AllocationInput, 'targetKind' | 'targetId'>,
  force = false,
): Promise<CalendarResult> {
  const claims = await requireUser();
  if (!isUuid(id)) return fail(claims.sub, 'alloc.update', 'id');
  // The target is fixed; validate the rest with a placeholder target.
  const parsed = parseAllocation({ ...input, targetKind: 'course', targetId: id });
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const { day, durationMinutes, startTime } = parsed.value;
  const supabase = await createSupabaseServerClient();

  if (startTime && !force) {
    const slot = { date: day, start: startTime, end: fromMinutes(toMinutes(startTime) + durationMinutes) };
    const conflicts = await conflictsFor(supabase, [slot], { allocationId: id });
    if (conflicts === null) return fail(claims.sub, 'alloc.update', 'load');
    if (conflicts.length > 0) return { ok: false, conflicts };
  }

  const { data, error } = await supabase
    .from('study_allocations')
    .update({ day, duration_minutes: durationMinutes, start_time: startTime })
    .eq('id', id)
    .select('id');
  if (error || !data?.length) return fail(claims.sub, 'alloc.update', error?.code ?? 'not_found');
  return done();
}

export async function deleteAllocation(id: string): Promise<CalendarResult> {
  const claims = await requireUser();
  if (!isUuid(id)) return fail(claims.sub, 'alloc.delete', 'id');
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('study_allocations').delete().eq('id', id);
  if (error) return fail(claims.sub, 'alloc.delete', error.code ?? 'db');
  return done();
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

/** "חסום זמן אישי": once, or weekly until a date. Overlaps are saved only with `force`. */
export async function createBlock(input: BlockInput, clientRequestId: string, force = false): Promise<CalendarResult> {
  const claims = await requireUser();
  const parsed = parseBlock(input);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  if (!isUuid(clientRequestId)) return fail(claims.sub, 'block.create', 'request_id');
  const b = parsed.value;
  const supabase = await createSupabaseServerClient();

  if (!force) {
    const conflicts = await conflictsFor(supabase, seriesSlots(b));
    if (conflicts === null) return fail(claims.sub, 'block.create', 'load');
    if (conflicts.length > 0) return { ok: false, conflicts };
  }

  const { error } = await supabase.from('unavailable_blocks').insert({
    title: b.title,
    start_date: b.date,
    start_time: b.start,
    end_time: b.end,
    repeats_weekly: b.repeatsWeekly,
    repeat_until: b.repeatUntil,
    client_request_id: clientRequestId,
  });
  if (error && error.code !== '23505') return fail(claims.sub, 'block.create', error.code ?? 'db');
  return done();
}

/** Moves one occurrence of a block (the rest of the series keeps its time). */
export async function moveOccurrence(
  blockId: string,
  originalDate: string,
  input: { date: string; start: string; end: string },
  force = false,
): Promise<CalendarResult> {
  const claims = await requireUser();
  if (!isUuid(blockId) || typeof originalDate !== 'string' || !DATE.test(originalDate)) return fail(claims.sub, 'occ.move', 'id');
  const parsed = parseOccurrenceMove(input);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const slot = parsed.value;
  const supabase = await createSupabaseServerClient();

  const block = await supabase.from('unavailable_blocks').select('repeats_weekly').eq('id', blockId).maybeSingle();
  if (block.error || !block.data) return fail(claims.sub, 'occ.move', 'not_found');

  if (!force) {
    // The occurrence being moved is not a conflict with itself.
    const conflicts = await conflictsFor(supabase, [slot], { occurrence: { blockId, originalDate } });
    if (conflicts === null) return fail(claims.sub, 'occ.move', 'load');
    if (conflicts.length > 0) return { ok: false, conflicts };
  }

  if (!block.data.repeats_weekly) {
    // A one-time block simply moves.
    const { error } = await supabase
      .from('unavailable_blocks')
      .update({ start_date: slot.date, start_time: slot.start, end_time: slot.end })
      .eq('id', blockId);
    if (error) return fail(claims.sub, 'occ.move', error.code ?? 'db');
    return done();
  }

  const error = await saveException(supabase, blockId, originalDate, {
    cancelled: false,
    new_date: slot.date,
    new_start_time: slot.start,
    new_end_time: slot.end,
  });
  if (error) return fail(claims.sub, 'occ.move', error.code ?? 'db');
  return done();
}

/** Cancels one occurrence of a weekly block (a one-time block is deleted instead). */
export async function cancelOccurrence(blockId: string, originalDate: string): Promise<CalendarResult> {
  const claims = await requireUser();
  if (!isUuid(blockId) || typeof originalDate !== 'string' || !DATE.test(originalDate)) return fail(claims.sub, 'occ.cancel', 'id');
  const supabase = await createSupabaseServerClient();
  const error = await saveException(supabase, blockId, originalDate, {
    cancelled: true,
    new_date: null,
    new_start_time: null,
    new_end_time: null,
  });
  if (error) return fail(claims.sub, 'occ.cancel', error.code ?? 'db');
  return done();
}

export async function deleteBlock(blockId: string): Promise<CalendarResult> {
  const claims = await requireUser();
  if (!isUuid(blockId)) return fail(claims.sub, 'block.delete', 'id');
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('unavailable_blocks').delete().eq('id', blockId);
  if (error) return fail(claims.sub, 'block.delete', error.code ?? 'db');
  return done();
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
  const claims = await requireUser();
  const day = typeof input?.date === 'string' && DATE.test(input.date) ? Date.parse(`${input.date}T12:00:00Z`) : NaN;
  if (
    !isUuid(input?.courseId) ||
    !SESSION_TYPES.includes(input.sessionType) ||
    Number.isNaN(day) ||
    typeof input.start !== 'string' ||
    !TIME.test(input.start) ||
    (input.scope !== 'one' && input.scope !== 'series')
  ) {
    return fail(claims.sub, 'session.hide', 'input');
  }
  const supabase = await createSupabaseServerClient();
  const rule = {
    course_id: input.courseId,
    session_type: input.sessionType,
    weekday: new Date(day).getUTCDay(),
    start_time: input.start,
  };
  const same = () =>
    supabase
      .from('session_hides')
      .select('id')
      .eq('course_id', rule.course_id)
      .eq('session_type', rule.session_type)
      .eq('weekday', rule.weekday)
      .eq('start_time', rule.start_time);
  const onDate = input.scope === 'one' ? input.date : null;

  if (input.scope === 'series') {
    // The series covers its single meetings: one line in "הוסרו מהיומן", not many.
    const { error } = await supabase
      .from('session_hides')
      .delete()
      .eq('course_id', rule.course_id)
      .eq('session_type', rule.session_type)
      .eq('weekday', rule.weekday)
      .eq('start_time', rule.start_time)
      .not('on_date', 'is', null);
    if (error) return fail(claims.sub, 'session.hide', error.code ?? 'db');
  }

  const inserted = await supabase.from('session_hides').insert({ ...rule, on_date: onDate }).select('id').maybeSingle();
  if (inserted.error && inserted.error.code !== '23505') return fail(claims.sub, 'session.hide', inserted.error.code ?? 'db');
  let id = inserted.data?.id;
  if (!id) {
    // Already removed (a double click): the rule that is there.
    const existing = await (onDate ? same().eq('on_date', onDate) : same().is('on_date', null)).maybeSingle();
    id = existing.data?.id;
  }
  revalidatePath('/calendar');
  revalidatePath('/');
  return { ok: true, id };
}

/** "החזר": takes a removal back, and the meetings return to the calendar. */
export async function restoreSession(id: string): Promise<CalendarResult> {
  const claims = await requireUser();
  if (!isUuid(id)) return fail(claims.sub, 'session.restore', 'id');
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('session_hides').delete().eq('id', id);
  if (error) return fail(claims.sub, 'session.restore', error.code ?? 'db');
  return done();
}
