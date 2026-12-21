import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarInput } from '@/domain/calendar-view';

const COURSE = '00000000-0000-4000-8000-000000000001';
const ALLOC = '00000000-0000-4000-8000-000000000003';
const BLOCK = '00000000-0000-4000-8000-000000000004';
const OTHER = '00000000-0000-4000-8000-000000000005';
const DAY = '2026-12-10'; // a Thursday
const NEXT_WEEK = '2026-12-17';

const empty: CalendarInput = {
  courses: [{ id: COURSE, name: 'אלגוריתמים', color: '#111111' }],
  sessions: [],
  exams: [],
  blocks: [],
  exceptions: [],
  allocations: [],
  assignments: [],
  sheets: [],
  sessionHides: [],
};
/** Study time for the course, 10:00 to 11:00. */
const study = (id: string, day = DAY) => ({ id, day, duration_minutes: 60, start_time: '10:00', course_id: COURSE, assignment_id: null, practice_sheet_id: null });
/** A block every Thursday from DAY, 10:00 to 11:00. */
const weekly = { id: BLOCK, title: 'עבודה', start_date: DAY, start_time: '10:00', end_time: '11:00', repeats_weekly: true, repeat_until: null };

let loaded: { input: CalendarInput; failed: boolean };
const loadCalendarInput = vi.fn(async () => loaded);
vi.mock('@/server/calendar/load-week', () => ({ loadCalendarInput }));

const { blockSlots, findConflicts } = await import('./placement');

const client = {} as never;
/** Sets what the calendar holds when the code under test reads it. */
const has = (input: Partial<CalendarInput>) => {
  loaded = { input: { ...empty, ...input }, failed: false };
};
/** A slot on the test day, unless another day is given. */
const slot = (start: string, end: string, date = DAY) => ({ date, start, end });

beforeEach(() => {
  loadCalendarInput.mockClear();
  has({});
});

describe('blockSlots: the times a block takes', () => {
  const block = { date: DAY, start: '10:30', end: '12:00', repeatsWeekly: false, repeatUntil: null };

  it('is one slot for a one-time block', () => {
    expect(blockSlots(block)).toEqual([slot('10:30', '12:00')]);
  });

  it('is one slot a week through the last day of a weekly block', () => {
    expect(blockSlots({ ...block, repeatsWeekly: true, repeatUntil: '2026-12-24' }).map((s) => s.date)).toEqual([DAY, NEXT_WEEK, '2026-12-24']);
  });

  it('stops before a last day that falls mid-week', () => {
    expect(blockSlots({ ...block, repeatsWeekly: true, repeatUntil: '2026-12-23' }).map((s) => s.date)).toEqual([DAY, NEXT_WEEK]);
  });

  it('is 26 weeks for a weekly block with no last day', () => {
    const slots = blockSlots({ ...block, repeatsWeekly: true, repeatUntil: null });
    expect(slots).toHaveLength(26);
    expect(slots.at(-1)).toEqual(slot('10:30', '12:00', '2027-06-03'));
  });
});

describe('findConflicts: what is in the way of these times', () => {
  it('is nothing, without reading the calendar, when there are no times', async () => {
    expect(await findConflicts(client, [])).toEqual([]);
    expect(loadCalendarInput).not.toHaveBeenCalled();
  });

  it('reads the calendar from the first day of the times to the last', async () => {
    await findConflicts(client, [slot('10:00', '11:00', NEXT_WEEK), slot('10:00', '11:00', DAY), slot('10:00', '11:00', '2026-12-24')]);
    expect(loadCalendarInput.mock.calls).toEqual([[client, DAY, '2026-12-24']]);
  });

  it('is nothing when the times are free', async () => {
    expect(await findConflicts(client, [slot('10:30', '11:30')])).toEqual([]);
  });

  it('says what is in the way and when', async () => {
    has({ allocations: [study(OTHER)] });
    expect(await findConflicts(client, [slot('10:30', '11:30')])).toEqual([
      { title: 'אלגוריתמים', meta: 'זמן למידה', date: DAY, start: '10:00', end: '11:00' },
    ]);
  });

  it('does not count something that only touches', async () => {
    has({ allocations: [study(OTHER)] });
    expect(await findConflicts(client, [slot('11:00', '12:00')])).toEqual([]);
    expect(await findConflicts(client, [slot('09:00', '10:00')])).toEqual([]);
  });

  it('does not count the same hours on another day', async () => {
    has({ allocations: [study(OTHER)] });
    expect(await findConflicts(client, [slot('10:30', '11:30', NEXT_WEEK)])).toEqual([]);
  });

  it('finds what is in the way of a later week of a series', async () => {
    has({ allocations: [study(OTHER, '2026-12-24')] });
    const series = [DAY, NEXT_WEEK, '2026-12-24'].map((d) => slot('10:30', '11:30', d));
    expect(await findConflicts(client, series)).toMatchObject([{ date: '2026-12-24', start: '10:00', end: '11:00' }]);
  });

  it('counts a class from the Yedion', async () => {
    has({ sessions: [{ id: 's1', course_id: COURSE, starts_at: '2026-12-10T08:00:00Z', ends_at: '2026-12-10T10:00:00Z', session_type: 'lecture', room: null, cancelled: false }] });
    expect(await findConflicts(client, [slot('11:30', '12:30')])).toMatchObject([{ date: DAY, start: '10:00', end: '12:00' }]);
  });

  it('counts a block, on each week it repeats', async () => {
    has({ blocks: [weekly] });
    expect(await findConflicts(client, [slot('10:30', '11:30'), slot('10:30', '11:30', NEXT_WEEK)])).toMatchObject([
      { title: 'עבודה', date: DAY },
      { title: 'עבודה', date: NEXT_WEEK },
    ]);
  });

  it('says so (null) when the calendar could not be read', async () => {
    loaded = { input: empty, failed: true };
    expect(await findConflicts(client, [slot('10:30', '11:30')])).toBeNull();
  });

  describe('the thing being moved is not in its own way', () => {
    it('a session of study time, but another session still is', async () => {
      has({ allocations: [study(ALLOC), study(OTHER)] });
      expect(await findConflicts(client, [slot('10:30', '11:30')], { allocationId: ALLOC })).toHaveLength(1);
      expect(await findConflicts(client, [slot('10:30', '11:30')])).toHaveLength(2);
    });

    it('one meeting of a weekly block', async () => {
      has({ blocks: [weekly] });
      expect(await findConflicts(client, [slot('10:30', '11:30')], { occurrence: { blockId: BLOCK, originalDate: DAY } })).toEqual([]);
    });

    it('but the block’s other meetings still are', async () => {
      has({ blocks: [weekly] });
      const moving = { occurrence: { blockId: BLOCK, originalDate: DAY } };
      expect(await findConflicts(client, [slot('10:30', '11:30', NEXT_WEEK)], moving)).toMatchObject([{ title: 'עבודה', date: NEXT_WEEK }]);
    });

    it('a meeting that was already moved once, known by the day it was first on', async () => {
      has({
        blocks: [weekly],
        exceptions: [{ block_id: BLOCK, original_date: DAY, cancelled: false, new_date: '2026-12-11', new_start_time: '14:00', new_end_time: '15:00' }],
      });
      const friday = slot('14:30', '15:30', '2026-12-11');
      expect(await findConflicts(client, [friday])).toMatchObject([{ title: 'עבודה', date: '2026-12-11', start: '14:00' }]);
      expect(await findConflicts(client, [friday], { occurrence: { blockId: BLOCK, originalDate: DAY } })).toEqual([]);
    });
  });
});
