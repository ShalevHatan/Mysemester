import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarInput } from '@/domain/calendar-view';
import { fakeSupabase } from '../../../../tests/fake-supabase';

const USER = '00000000-0000-0000-0000-00000000000a';
const db = fakeSupabase();
const revalidatePath = vi.fn();
const logEvent = vi.fn();

const COURSE = '00000000-0000-4000-8000-000000000001';
const REQUEST = '00000000-0000-4000-8000-000000000002';
const ALLOC = '00000000-0000-4000-8000-000000000003';
const BLOCK = '00000000-0000-4000-8000-000000000004';
const OTHER = '00000000-0000-4000-8000-000000000005';
const DAY = '2026-12-10'; // a Thursday

/** The student's calendar around the slot being checked: empty, or with study time at 10:00 to 11:00. */
const calendar = (allocationId?: string): CalendarInput => ({
  courses: [{ id: COURSE, name: 'אלגוריתמים', color: '#111111' }],
  sessions: [],
  exams: [],
  blocks: [],
  exceptions: [],
  allocations: allocationId
    ? [{ id: allocationId, day: DAY, duration_minutes: 60, start_time: '10:00', course_id: COURSE, assignment_id: null, practice_sheet_id: null }]
    : [],
  assignments: [],
  sheets: [],
  sessionHides: [],
});
let loaded: { input: CalendarInput; failed: boolean } = { input: calendar(), failed: false };
const loadCalendarInput = vi.fn(async () => loaded);

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/server/auth/require-user', () => ({ requireUser: vi.fn(async () => ({ sub: USER })) }));
vi.mock('@/server/log', () => ({ logEvent }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => db.client }));
vi.mock('@/server/calendar/load-week', () => ({ loadCalendarInput }));

const actions = await import('./actions');

const REFRESHED = [['/calendar'], ['/']];
const FAILED = { ok: false, failed: true };
/** The log call a refused or failed write makes, with its code. */
const logged = (code: string) => ['calendar.write', { userId: USER, status: 'error', code }];

beforeEach(() => {
  db.reset();
  db.answer({ data: null, error: null });
  revalidatePath.mockClear();
  logEvent.mockClear();
  loadCalendarInput.mockClear();
  loaded = { input: calendar(), failed: false };
});

describe('createAllocation', () => {
  const form = { targetKind: 'course', targetId: COURSE, day: DAY, hours: '1', minutes: '30', start: '' };
  const timed = { ...form, minutes: '0', start: '10:30' };

  it('saves study time with no hour without looking for overlaps', async () => {
    expect(await actions.createAllocation(form, REQUEST)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['study_allocations']]);
    expect(db.args('insert')).toEqual([
      [
        {
          course_id: COURSE,
          assignment_id: null,
          practice_sheet_id: null,
          day: DAY,
          duration_minutes: 90,
          start_time: null,
          kind: 'study',
          client_request_id: REQUEST,
        },
      ],
    ]);
    expect(loadCalendarInput).not.toHaveBeenCalled();
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('answers with the form’s errors per field, without touching the database or the log', async () => {
    expect(await actions.createAllocation({ ...form, hours: '0', minutes: '0' }, REQUEST)).toMatchObject({ ok: false, errors: { duration: expect.any(String) } });
    expect(db.touched()).toBe(false);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('refuses and logs a request id that is not a UUID', async () => {
    expect(await actions.createAllocation(form, 'nope')).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.create:request_id')]);
    expect(db.touched()).toBe(false);
  });

  it('does not save over something else in the calendar, and says what is in the way', async () => {
    loaded = { input: calendar(OTHER), failed: false };
    const result = await actions.createAllocation(timed, REQUEST);
    expect(result).toMatchObject({ ok: false, conflicts: [{ date: DAY, start: '10:00', end: '11:00' }] });
    expect(result).not.toHaveProperty('failed');
    expect(db.args('insert')).toEqual([]);
    expect(logEvent).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('saves over it when the student says to', async () => {
    loaded = { input: calendar(OTHER), failed: false };
    expect(await actions.createAllocation(timed, REQUEST, true)).toEqual({ ok: true });
    expect(loadCalendarInput).not.toHaveBeenCalled();
    expect(db.args('insert')[0][0]).toMatchObject({ start_time: '10:30', duration_minutes: 60 });
  });

  it('fails when the calendar could not be read to look for overlaps', async () => {
    loaded = { input: calendar(), failed: true };
    expect(await actions.createAllocation(timed, REQUEST)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.create:load')]);
    expect(db.args('insert')).toEqual([]);
  });

  it('counts a repeated request as saved', async () => {
    db.answer({ error: { code: '23505' } });
    expect(await actions.createAllocation(form, REQUEST)).toEqual({ ok: true });
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('reports a database error with its code and refreshes nothing', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await actions.createAllocation(form, REQUEST)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.create:42501')]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('updateAllocation', () => {
  const form = { day: DAY, hours: '1', minutes: '0', start: '10:00' };

  it('moves the session, and does not count the session itself as an overlap', async () => {
    loaded = { input: calendar(ALLOC), failed: false };
    db.answer({ data: [{ id: ALLOC }], error: null });
    expect(await actions.updateAllocation(ALLOC, form)).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ day: DAY, duration_minutes: 60, start_time: '10:00' }]]);
    expect(db.args('eq')).toEqual([['id', ALLOC]]);
    // Only study time that is not marked: the condition is part of the query itself.
    expect(db.args('is')).toEqual([['outcome', null]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('sets the topic when the form sends one, and clears it when sent empty', async () => {
    loaded = { input: calendar(ALLOC), failed: false };
    db.answer({ data: [{ id: ALLOC }], error: null });
    expect(await actions.updateAllocation(ALLOC, { ...form, note: '  פרק 4 ' })).toEqual({ ok: true });
    db.answer({ data: [{ id: ALLOC }], error: null });
    expect(await actions.updateAllocation(ALLOC, { ...form, note: '' })).toEqual({ ok: true });
    expect(db.args('update')).toEqual([
      [{ day: DAY, duration_minutes: 60, start_time: '10:00', note: 'פרק 4' }],
      [{ day: DAY, duration_minutes: 60, start_time: '10:00', note: null }],
    ]);
  });

  it('refuses a topic that is too long', async () => {
    expect(await actions.updateAllocation(ALLOC, { ...form, note: 'א'.repeat(81) })).toMatchObject({ ok: false, errors: { note: expect.any(String) } });
    expect(db.touched()).toBe(false);
  });

  it('does not move it over another session', async () => {
    loaded = { input: calendar(OTHER), failed: false };
    expect(await actions.updateAllocation(ALLOC, form)).toMatchObject({ ok: false, conflicts: [{ start: '10:00' }] });
    expect(db.args('update')).toEqual([]);
  });

  it('refuses and logs a bad id before it looks at the form', async () => {
    expect(await actions.updateAllocation('nope', { ...form, day: 'מחר' })).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.update:id')]);
  });

  it('answers with the form’s errors per field', async () => {
    expect(await actions.updateAllocation(ALLOC, { ...form, day: 'מחר' })).toMatchObject({ ok: false, errors: { day: expect.any(String) } });
    expect(db.touched()).toBe(false);
  });

  it('fails when no session changed (not the student’s, or gone)', async () => {
    db.answer({ data: [], error: null });
    expect(await actions.updateAllocation(ALLOC, { ...form, start: '' })).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.update:not_found')]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('markAllocation', () => {
  const COPY = '00000000-0000-4000-8000-000000000009';
  // The make-up day is checked against the real "today", so it is far ahead.
  const AHEAD = '2099-01-01';
  const row = { data: { duration_minutes: 60 }, error: null };

  it('"למדתי": marks through the function, with no make-up', async () => {
    expect(await actions.markAllocation(ALLOC, 'done')).toEqual({ ok: true });
    expect(db.args('rpc')).toEqual([['mark_allocation', { p_id: ALLOC, p_outcome: 'done' }]]);
    expect(loadCalendarInput).not.toHaveBeenCalled();
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('"בלי להשלים": missed with no make-up', async () => {
    expect(await actions.markAllocation(ALLOC, 'missed')).toEqual({ ok: true });
    expect(db.args('rpc')).toEqual([['mark_allocation', { p_id: ALLOC, p_outcome: 'missed' }]]);
  });

  it('missed with a free time: checks the time against the calendar, then marks and copies in one call, and answers the make-up', async () => {
    db.answer(row, { data: COPY, error: null });
    expect(await actions.markAllocation(ALLOC, 'missed', { day: AHEAD, start: '14:15' })).toEqual({ ok: true, id: COPY });
    expect(loadCalendarInput).toHaveBeenCalledWith(db.client, AHEAD, AHEAD);
    expect(db.args('rpc')).toEqual([['mark_allocation', { p_id: ALLOC, p_outcome: 'missed', p_makeup_day: AHEAD, p_makeup_start: '14:15' }]]);
  });

  it('a time that was taken meanwhile is refused with what is in the way, and nothing is marked', async () => {
    loaded = { input: { ...calendar(OTHER), allocations: [{ ...calendar(OTHER).allocations[0], day: AHEAD }] }, failed: false };
    db.answer(row);
    expect(await actions.markAllocation(ALLOC, 'missed', { day: AHEAD, start: '10:30' })).toMatchObject({ ok: false, conflicts: [{ start: '10:00' }] });
    expect(db.args('rpc')).toEqual([]);
  });

  it('the original is never in the way of its own make-up', async () => {
    loaded = { input: { ...calendar(ALLOC), allocations: [{ ...calendar(ALLOC).allocations[0], day: AHEAD }] }, failed: false };
    db.answer(row, { data: COPY, error: null });
    expect(await actions.markAllocation(ALLOC, 'missed', { day: AHEAD, start: '10:30' })).toEqual({ ok: true, id: COPY });
  });

  it('"שמור בכל זאת" and a make-up with no hour skip the overlap check', async () => {
    db.answer(row, { data: COPY, error: null });
    expect(await actions.markAllocation(ALLOC, 'missed', { day: AHEAD, start: '10:30' }, true)).toEqual({ ok: true, id: COPY });
    db.answer(row, { data: COPY, error: null });
    expect(await actions.markAllocation(ALLOC, 'missed', { day: AHEAD, start: '' })).toEqual({ ok: true, id: COPY });
    expect(loadCalendarInput).not.toHaveBeenCalled();
    expect(db.args('rpc').at(-1)).toEqual(['mark_allocation', { p_id: ALLOC, p_outcome: 'missed', p_makeup_day: AHEAD }]);
  });

  it('refuses a make-up day that is missing or passed, and an hour that runs past midnight', async () => {
    db.answer(row);
    expect(await actions.markAllocation(ALLOC, 'missed', { day: '', start: '' })).toMatchObject({ ok: false, errors: { day: expect.any(String) } });
    expect(await actions.markAllocation(ALLOC, 'missed', { day: '2020-01-01', start: '10:00' })).toMatchObject({ ok: false, errors: { day: expect.any(String) } });
    expect(await actions.markAllocation(ALLOC, 'missed', { day: AHEAD, start: '23:30' })).toMatchObject({ ok: false, errors: { start: expect.any(String) } });
    expect(db.args('rpc')).toEqual([]);
  });

  it('the database has the last word on a make-up in the past', async () => {
    db.answer(row, { data: null, error: { code: 'SM004' } });
    expect(await actions.markAllocation(ALLOC, 'missed', { day: AHEAD, start: '' })).toMatchObject({ ok: false, errors: { day: expect.any(String) } });
  });

  it('refuses and logs what the browser may not send', async () => {
    expect(await actions.markAllocation('nope', 'done')).toEqual(FAILED);
    expect(await actions.markAllocation(ALLOC, 'later' as never)).toEqual(FAILED);
    expect(await actions.markAllocation(ALLOC, 'done', { day: AHEAD, start: '' })).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.mark:id'), logged('alloc.mark:outcome'), logged('alloc.mark:outcome')]);
    expect(db.touched()).toBe(false);
  });

  it('reports a refusal of the database (not started, marked otherwise) with its code', async () => {
    db.answer({ data: null, error: { code: 'SM001' } });
    expect(await actions.markAllocation(ALLOC, 'done')).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.mark:SM001')]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('a study time that is gone fails before anything is marked', async () => {
    db.answer({ data: null, error: null });
    expect(await actions.markAllocation(ALLOC, 'missed', { day: AHEAD, start: '10:00' })).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.mark:not_found')]);
    expect(db.args('rpc')).toEqual([]);
  });
});

describe('unmarkAllocation', () => {
  it('takes the mark back through the function', async () => {
    expect(await actions.unmarkAllocation(ALLOC)).toEqual({ ok: true });
    expect(db.args('rpc')).toEqual([['unmark_allocation', { p_id: ALLOC }]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('says so when the make-up itself is marked, and changes nothing', async () => {
    db.answer({ data: null, error: { code: 'SM003' } });
    expect(await actions.unmarkAllocation(ALLOC)).toEqual({ ok: false, makeupMarked: true });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('refuses a bad id and reports a database error', async () => {
    expect(await actions.unmarkAllocation('nope')).toEqual(FAILED);
    db.answer({ data: null, error: { code: '42501' } });
    expect(await actions.unmarkAllocation(ALLOC)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.unmark:id'), logged('alloc.unmark:42501')]);
  });
});

describe('suggestMakeup', () => {
  it('offers the first free times of the coming seven days, for the length of the missed time', async () => {
    db.answer({ data: { duration_minutes: 90 }, error: null });
    const r = await actions.suggestMakeup(ALLOC);
    expect(r).toMatchObject({ ok: true, slots: [{ start: '08:00' }, { start: '08:00' }, { start: '08:00' }] });
    const [, from, to] = loadCalendarInput.mock.calls[0] as unknown as [unknown, string, string];
    expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBe(6);
    // A read: no page is refreshed.
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('answers no slots when the week is full', async () => {
    db.answer({ data: { duration_minutes: 16 * 60 }, error: null });
    expect(await actions.suggestMakeup(ALLOC)).toEqual({ ok: true, slots: [] });
  });

  it('fails when the calendar cannot be read, the study time is gone, or the id is bad', async () => {
    db.answer({ data: { duration_minutes: 60 }, error: null });
    loaded = { input: calendar(), failed: true };
    expect(await actions.suggestMakeup(ALLOC)).toEqual(FAILED);
    db.answer({ data: null, error: null });
    expect(await actions.suggestMakeup(ALLOC)).toEqual(FAILED);
    expect(await actions.suggestMakeup('nope')).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.suggest:load'), logged('alloc.suggest:not_found'), logged('alloc.suggest:id')]);
  });
});

describe('deleteAllocation', () => {
  it('deletes the session', async () => {
    expect(await actions.deleteAllocation(ALLOC)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['study_allocations']]);
    expect(db.args('eq')).toEqual([['id', ALLOC]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('refuses and logs a bad id', async () => {
    expect(await actions.deleteAllocation('nope')).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.delete:id')]);
    expect(db.touched()).toBe(false);
  });

  it('reports a database error', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await actions.deleteAllocation(ALLOC)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('alloc.delete:42501')]);
  });
});

describe('createBlock', () => {
  const form = { title: ' עבודה ', date: DAY, start: '10:30', end: '12:00', repeatsWeekly: true, repeatUntil: '2026-12-31' };

  it('saves a weekly block when nothing is in the way', async () => {
    expect(await actions.createBlock(form, REQUEST)).toEqual({ ok: true });
    expect(db.args('insert')).toEqual([
      [{ title: 'עבודה', start_date: DAY, start_time: '10:30', end_time: '12:00', repeats_weekly: true, repeat_until: '2026-12-31', client_request_id: REQUEST }],
    ]);
    expect(loadCalendarInput).toHaveBeenCalledWith(db.client, DAY, '2026-12-31');
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('does not save over something else, and says what is in the way', async () => {
    loaded = { input: calendar(OTHER), failed: false };
    expect(await actions.createBlock(form, REQUEST)).toMatchObject({ ok: false, conflicts: [{ date: DAY, start: '10:00', end: '11:00' }] });
    expect(db.args('insert')).toEqual([]);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('saves over it when the student says to', async () => {
    loaded = { input: calendar(OTHER), failed: false };
    expect(await actions.createBlock(form, REQUEST, true)).toEqual({ ok: true });
    expect(loadCalendarInput).not.toHaveBeenCalled();
  });

  it('answers with the form’s errors per field', async () => {
    expect(await actions.createBlock({ ...form, end: '09:00' }, REQUEST)).toMatchObject({ ok: false, errors: { end: expect.any(String) } });
    expect(db.touched()).toBe(false);
  });

  it('refuses and logs a request id that is not a UUID', async () => {
    expect(await actions.createBlock(form, 'nope')).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('block.create:request_id')]);
  });

  it('fails when the calendar could not be read', async () => {
    loaded = { input: calendar(), failed: true };
    expect(await actions.createBlock(form, REQUEST)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('block.create:load')]);
  });

  it('counts a repeated request as saved, and reports any other database error', async () => {
    db.answer({ error: { code: '23505' } });
    expect(await actions.createBlock(form, REQUEST, true)).toEqual({ ok: true });
    db.answer({ error: { code: '42501' } });
    expect(await actions.createBlock(form, REQUEST, true)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('block.create:42501')]);
  });
});

describe('moveOccurrence', () => {
  const to = { date: '2026-12-11', start: '14:00', end: '15:00' };

  it('simply moves a one-time block', async () => {
    db.answer({ data: { repeats_weekly: false }, error: null }, { error: null });
    expect(await actions.moveOccurrence(BLOCK, DAY, to)).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ start_date: '2026-12-11', start_time: '14:00', end_time: '15:00' }]]);
    expect(db.args('insert')).toEqual([]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('moves one meeting of a weekly block and leaves the rest', async () => {
    db.answer({ data: { repeats_weekly: true }, error: null }, { data: null, error: null }, { error: null });
    expect(await actions.moveOccurrence(BLOCK, DAY, to)).toEqual({ ok: true });
    expect(db.args('insert')).toEqual([
      [{ block_id: BLOCK, original_date: DAY, cancelled: false, new_date: '2026-12-11', new_start_time: '14:00', new_end_time: '15:00' }],
    ]);
  });

  it('changes a meeting that was already moved once', async () => {
    db.answer({ data: { repeats_weekly: true }, error: null }, { data: { id: OTHER }, error: null }, { error: null });
    expect(await actions.moveOccurrence(BLOCK, DAY, to)).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ cancelled: false, new_date: '2026-12-11', new_start_time: '14:00', new_end_time: '15:00' }]]);
    expect(db.args('eq')).toContainEqual(['id', OTHER]);
  });

  it('does not move it over something else', async () => {
    loaded = { input: calendar(OTHER), failed: false };
    db.answer({ data: { repeats_weekly: false }, error: null });
    expect(await actions.moveOccurrence(BLOCK, '2026-12-03', { date: DAY, start: '10:30', end: '11:30' })).toMatchObject({ ok: false, conflicts: [{ start: '10:00' }] });
    expect(db.args('update')).toEqual([]);
  });

  it.each([
    ['nope', DAY],
    [BLOCK, '10.12.2026'],
  ])('refuses and logs the block %o on the day %o', async (blockId, day) => {
    expect(await actions.moveOccurrence(blockId, day, to)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('occ.move:id')]);
    expect(db.touched()).toBe(false);
  });

  it('answers with the form’s errors per field', async () => {
    expect(await actions.moveOccurrence(BLOCK, DAY, { ...to, end: '13:00' })).toMatchObject({ ok: false, errors: { end: expect.any(String) } });
    expect(db.touched()).toBe(false);
  });

  it('fails when the block is not the student’s, or gone', async () => {
    db.answer({ data: null, error: null });
    expect(await actions.moveOccurrence(BLOCK, DAY, to)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('occ.move:not_found')]);
  });

  it('reports a database error on the move', async () => {
    db.answer({ data: { repeats_weekly: false }, error: null }, { error: { code: '42501' } });
    expect(await actions.moveOccurrence(BLOCK, DAY, to, true)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('occ.move:42501')]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('cancelOccurrence', () => {
  it('cancels one meeting of a weekly block', async () => {
    db.answer({ data: null, error: null }, { error: null });
    expect(await actions.cancelOccurrence(BLOCK, DAY)).toEqual({ ok: true });
    expect(db.args('insert')).toEqual([[{ block_id: BLOCK, original_date: DAY, cancelled: true, new_date: null, new_start_time: null, new_end_time: null }]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('refuses and logs a bad block or day', async () => {
    expect(await actions.cancelOccurrence(BLOCK, 'מחר')).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('occ.cancel:id')]);
    expect(db.touched()).toBe(false);
  });

  it('reports a database error', async () => {
    db.answer({ data: null, error: { code: '42501' } });
    expect(await actions.cancelOccurrence(BLOCK, DAY)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('occ.cancel:42501')]);
  });
});

describe('deleteBlock', () => {
  it('deletes the block', async () => {
    expect(await actions.deleteBlock(BLOCK)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['unavailable_blocks']]);
    expect(db.args('eq')).toEqual([['id', BLOCK]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('refuses and logs a bad id', async () => {
    expect(await actions.deleteBlock('nope')).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('block.delete:id')]);
  });

  it('reports a database error', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await actions.deleteBlock(BLOCK)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('block.delete:42501')]);
  });
});

describe('hideSession', () => {
  const meeting = { courseId: COURSE, sessionType: 'lecture', date: DAY, start: '10:30', scope: 'one' as const };
  const rule = { course_id: COURSE, session_type: 'lecture', weekday: 4, start_time: '10:30' };

  it('removes one meeting and hands back the rule’s id for "בטל"', async () => {
    db.answer({ error: null }, { data: { id: OTHER }, error: null });
    expect(await actions.hideSession(meeting)).toEqual({ ok: true, id: OTHER });
    expect(db.args('insert')).toEqual([[{ ...rule, on_date: DAY }]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('a meeting that was moved is removed: its move goes first, and only its move', async () => {
    db.answer({ error: null }, { data: { id: OTHER }, error: null });
    await actions.hideSession(meeting);
    expect(db.args('delete')).toHaveLength(1);
    expect(db.args('eq')).toContainEqual(['on_date', DAY]);
    expect(db.args('not')).toEqual([['new_date', 'is', null]]);
  });

  it('removes the whole series, and its single removals with it', async () => {
    db.answer({ error: null }, { data: { id: OTHER }, error: null });
    expect(await actions.hideSession({ ...meeting, scope: 'series' })).toEqual({ ok: true, id: OTHER });
    expect(db.args('delete')).toHaveLength(1);
    expect(db.args('not')).toEqual([['on_date', 'is', null]]);
    expect(db.args('insert')).toEqual([[{ ...rule, on_date: null }]]);
  });

  it('hands back the rule that is there on a double click', async () => {
    db.answer({ error: null }, { data: null, error: { code: '23505' } }, { data: { id: ALLOC }, error: null });
    expect(await actions.hideSession(meeting)).toEqual({ ok: true, id: ALLOC });
    expect(logEvent).not.toHaveBeenCalled();
  });

  it.each([
    { ...meeting, courseId: 'nope' },
    { ...meeting, sessionType: 'party' },
    { ...meeting, date: 'מחר' },
    { ...meeting, start: '25:00' },
    { ...meeting, scope: 'all' },
    null,
  ])('refuses and logs the input %o', async (input) => {
    expect(await actions.hideSession(input as never)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('session.hide:input')]);
    expect(db.touched()).toBe(false);
  });

  it('reports a database error', async () => {
    db.answer({ data: null, error: { code: '42501' } });
    expect(await actions.hideSession(meeting)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('session.hide:42501')]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('moveSession', () => {
  // The lecture of Thursday 10.12 at 10:30, as the Yedion has it.
  const meeting = { courseId: COURSE, sessionType: 'lecture', date: DAY, start: '10:30' };
  const rule = { course_id: COURSE, session_type: 'lecture', weekday: 4, start_time: '10:30' };
  const to = { date: '2026-12-08', start: '14:00', end: '15:30' };

  it('saves where the meeting is now as a rule of that one meeting, in place of the rule it had', async () => {
    expect(await actions.moveSession(meeting, to)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['session_hides'], ['session_hides']]);
    expect(db.args('delete')).toHaveLength(1);
    expect(db.args('eq')).toEqual([['course_id', COURSE], ['session_type', 'lecture'], ['weekday', 4], ['start_time', '10:30'], ['on_date', DAY]]);
    expect(db.args('insert')).toEqual([[{ ...rule, on_date: DAY, new_date: '2026-12-08', new_start_time: '14:00', new_end_time: '15:30' }]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('back in its own place, the rule only goes', async () => {
    expect(await actions.moveSession(meeting, { date: DAY, start: '10:30', end: '12:00' })).toEqual({ ok: true });
    expect(db.args('delete')).toHaveLength(1);
    expect(db.args('insert')).toEqual([]);
  });

  it.each([
    [{ ...meeting, courseId: 'nope' }, to],
    [{ ...meeting, sessionType: 'party' }, to],
    [{ ...meeting, date: 'מחר' }, to],
    [{ ...meeting, start: '25:00' }, to],
    [meeting, { ...to, date: 'מחר' }],
    [meeting, { ...to, end: '14:00' }],
    [meeting, { ...to, end: '24:00' }],
    // Another week: the Sunday after, and the Saturday before.
    [meeting, { ...to, date: '2026-12-13' }],
    [meeting, { ...to, date: '2026-12-05' }],
    [null, to],
    [meeting, null],
  ])('refuses and logs the input %o to %o', async (which, where) => {
    expect(await actions.moveSession(which as never, where as never)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('session.move:input')]);
    expect(db.touched()).toBe(false);
  });

  it('reports a database error, and the page is read again: the rule it had may be gone', async () => {
    db.answer({ error: null }, { error: { code: '23514' } });
    expect(await actions.moveSession(meeting, to)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('session.move:23514')]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('saves nothing when the rule it had could not be taken away', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await actions.moveSession(meeting, to)).toEqual(FAILED);
    expect(db.args('insert')).toEqual([]);
  });
});

describe('restoreSession', () => {
  it('takes the removal back', async () => {
    expect(await actions.restoreSession(OTHER)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['session_hides']]);
    expect(db.args('eq')).toEqual([['id', OTHER]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('refuses and logs a bad id', async () => {
    expect(await actions.restoreSession('nope')).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('session.restore:id')]);
  });

  it('reports a database error', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await actions.restoreSession(OTHER)).toEqual(FAILED);
    expect(logEvent.mock.calls).toEqual([logged('session.restore:42501')]);
  });
});
