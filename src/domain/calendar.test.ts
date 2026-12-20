import { describe, expect, it } from 'vitest';
import {
  addMonths,
  allocationSlot,
  formatDay,
  shiftMonth,
  spokenRange,
  timeOptions,
  dailyPlannedLoad,
  draggedStart,
  expandBlocks,
  findOverlaps,
  slotInstant,
  monthDays,
  weekDays,
  type BlockRow,
  type ExceptionRow,
} from './calendar';

const weekly: BlockRow = {
  id: 'b1',
  title: 'משמרת',
  start_date: '2026-10-18', // Sunday
  start_time: '16:00:00',
  end_time: '20:00:00',
  repeats_weekly: true,
  repeat_until: '2026-11-15',
};

describe('expandBlocks', () => {
  it('repeats a weekly block on the same weekday until repeat_until, inclusive', () => {
    const occ = expandBlocks([weekly], [], '2026-10-01', '2026-12-31');
    expect(occ.map((o) => o.date)).toEqual(['2026-10-18', '2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15']);
    expect(occ.every((o) => o.start === '16:00' && o.end === '20:00' && o.title === 'משמרת')).toBe(true);
  });

  it('keeps the local time across the DST change (Israel leaves summer time on 25.10.2026)', () => {
    const occ = expandBlocks([weekly], [], '2026-10-18', '2026-10-31');
    expect(occ.map((o) => o.start)).toEqual(['16:00', '16:00']);
    // The instant differs: UTC+3 before, UTC+2 after.
    expect(slotInstant(occ[0].date, occ[0].start).toISOString()).toBe('2026-10-18T13:00:00.000Z');
    expect(slotInstant(occ[1].date, occ[1].start).toISOString()).toBe('2026-10-25T14:00:00.000Z');
  });

  it('returns only occurrences inside the range', () => {
    expect(expandBlocks([weekly], [], '2026-11-02', '2026-11-08').map((o) => o.date)).toEqual(['2026-11-08']);
  });

  it('a one-time block occurs once', () => {
    const once: BlockRow = { ...weekly, id: 'b2', repeats_weekly: false, repeat_until: null };
    expect(expandBlocks([once], [], '2026-10-01', '2026-12-31').map((o) => o.date)).toEqual(['2026-10-18']);
  });

  it('a weekly block without an end repeats through the whole range', () => {
    const open: BlockRow = { ...weekly, repeat_until: null };
    expect(expandBlocks([open], [], '2026-12-01', '2026-12-31')).toHaveLength(4);
  });

  it('applies exceptions: a cancelled occurrence disappears, a moved one takes its new slot', () => {
    const ex: ExceptionRow[] = [
      { block_id: 'b1', original_date: '2026-10-25', cancelled: true, new_date: null, new_start_time: null, new_end_time: null },
      { block_id: 'b1', original_date: '2026-11-01', cancelled: false, new_date: '2026-11-03', new_start_time: '10:00:00', new_end_time: '14:00:00' },
    ];
    const occ = expandBlocks([weekly], ex, '2026-10-18', '2026-11-08');
    expect(occ.map((o) => [o.date, o.start, o.end, o.originalDate, o.moved])).toEqual([
      ['2026-10-18', '16:00', '20:00', '2026-10-18', false],
      ['2026-11-03', '10:00', '14:00', '2026-11-01', true],
      ['2026-11-08', '16:00', '20:00', '2026-11-08', false],
    ]);
  });

  it('includes an occurrence moved into the range from outside it', () => {
    const ex: ExceptionRow[] = [
      { block_id: 'b1', original_date: '2026-11-08', cancelled: false, new_date: '2026-11-06', new_start_time: '08:00', new_end_time: '09:00' },
    ];
    expect(expandBlocks([weekly], ex, '2026-11-02', '2026-11-07').map((o) => o.date)).toEqual(['2026-11-06']);
  });
});

describe('findOverlaps', () => {
  const events = [
    { id: 'x', date: '2026-11-03', start: '10:00', end: '12:00', label: 'הרצאה' },
    { id: 'y', date: '2026-11-03', start: '14:00', end: '15:00', label: 'תפוס' },
    { id: 'z', date: '2026-11-04', start: '10:00', end: '12:00', label: 'מחר' },
  ];

  it('finds events on the same day whose half-open ranges intersect', () => {
    expect(findOverlaps({ date: '2026-11-03', start: '11:00', end: '14:30' }, events).map((e) => e.id)).toEqual(['x', 'y']);
  });

  it('touching events do not overlap', () => {
    expect(findOverlaps({ date: '2026-11-03', start: '12:00', end: '14:00' }, events)).toEqual([]);
  });

  it('ignores another day and the candidate itself', () => {
    expect(findOverlaps({ id: 'x', date: '2026-11-03', start: '10:00', end: '12:00' }, events)).toEqual([]);
  });
});

describe('allocationSlot', () => {
  it('turns a start and a duration into a local slot, or null without a start', () => {
    expect(allocationSlot({ day: '2026-11-03', start_time: '22:30:00', duration_minutes: 90 })).toEqual({
      date: '2026-11-03',
      start: '22:30',
      end: '24:00',
    });
    expect(allocationSlot({ day: '2026-11-03', start_time: null, duration_minutes: 90 })).toBeNull();
  });
});

describe('dailyPlannedLoad', () => {
  const allocations = [
    { day: '2026-11-03', duration_minutes: 90, done: false },
    { day: '2026-11-03', duration_minutes: 60, done: true },
    { day: '2026-11-04', duration_minutes: 30, done: false },
  ];

  it('sums a future day, leaving out time planned for finished targets', () => {
    expect(dailyPlannedLoad(allocations, '2026-11-03', '2026-11-02')).toBe(90);
  });

  it('a past day shows the plan as it was, finished targets included', () => {
    expect(dailyPlannedLoad(allocations, '2026-11-03', '2026-11-05')).toBe(150);
  });

  it('counts untimed allocations too, once', () => {
    expect(dailyPlannedLoad([{ day: '2026-11-04', duration_minutes: 45, done: false }], '2026-11-04', '2026-11-04')).toBe(45);
  });
});

describe('weekDays', () => {
  it('lists Sunday to Saturday of the week that contains a day', () => {
    expect(weekDays('2026-11-04')).toEqual([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
    ]);
  });
});

describe('monthDays', () => {
  it('lists whole weeks, Sunday to Saturday, that cover the month', () => {
    const days = monthDays('2026-12'); // 1 December 2026 is a Tuesday
    expect(days[0]).toBe('2026-11-29');
    expect(days[days.length - 1]).toBe('2027-01-02');
    expect(days).toHaveLength(35);
  });

  it('needs no extra week when the month starts on Sunday and ends on Saturday', () => {
    const days = monthDays('2026-02'); // 1 February 2026 is a Sunday, 28 days
    expect(days[0]).toBe('2026-02-01');
    expect(days).toHaveLength(28);
  });

  it('takes six weeks when it has to', () => {
    expect(monthDays('2026-08')).toHaveLength(42); // starts on Saturday, 31 days
  });
});

describe('draggedStart', () => {
  const FIRST = 6 * 60;
  const LAST = 24 * 60;

  it('lands on quarter hours', () => {
    expect(draggedStart(600, 60, 50, FIRST, LAST)).toBe(645); // 10:00 -> 10:45
    expect(draggedStart(490, 60, 20, FIRST, LAST)).toBe(510); // 08:10 -> 08:30
    expect(draggedStart(600, 60, -120, FIRST, LAST)).toBe(480);
  });

  it('keeps the start as it is for a sideways drag, even off the quarter hour or before the grid', () => {
    expect(draggedStart(490, 60, 0, FIRST, LAST)).toBe(490);
    expect(draggedStart(490, 60, 7, FIRST, LAST)).toBe(490);
    expect(draggedStart(300, 60, -7, FIRST, LAST)).toBe(300);
  });

  it('stays inside the grid: not before its first hour, and ending by its last', () => {
    expect(draggedStart(420, 60, -200, FIRST, LAST)).toBe(360);
    expect(draggedStart(1320, 90, 300, FIRST, LAST)).toBe(1350);
    expect(draggedStart(1320, 50, 300, FIRST, LAST)).toBe(1390); // ends at 24:00
  });
});

describe('formatDay', () => {
  it('writes day, month, year, without leading zeros', () => {
    expect(formatDay('2026-12-05')).toBe('5.12.2026');
    expect(formatDay('2027-01-31')).toBe('31.1.2027');
  });
});

describe('spokenRange', () => {
  it('reads a range from its start to its end', () => {
    expect(spokenRange('09:00', '10:30')).toBe('מ־09:00 עד 10:30');
  });

  it('is one time when the range has no length', () => {
    expect(spokenRange('09:00', '09:00')).toBe('09:00');
  });
});

describe('addMonths', () => {
  it('crosses the year in both directions', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-05', 0)).toBe('2026-05');
  });
});

describe('timeOptions', () => {
  it('offers every quarter of an hour, in order, on a 24-hour clock', () => {
    const times = timeOptions('');
    expect(times).toHaveLength(96);
    expect(times[0]).toBe('00:00');
    expect(times[65]).toBe('16:15');
    expect(times[95]).toBe('23:45');
  });

  it('keeps a saved time that is off the quarter hour, and an extra time, in their place', () => {
    const times = timeOptions('08:10', ['23:59']);
    expect(times).toHaveLength(98);
    expect(times[times.indexOf('08:10') - 1]).toBe('08:00');
    expect(times.at(-1)).toBe('23:59');
    expect(timeOptions('16:00', ['23:59'])).toHaveLength(97);
  });
});

describe('shiftMonth', () => {
  it('keeps the day of the month', () => {
    expect(shiftMonth('2026-12-20', 1)).toBe('2027-01-20');
    expect(shiftMonth('2026-12-20', -1)).toBe('2026-11-20');
  });

  it('stops at the last day of a shorter month', () => {
    expect(shiftMonth('2027-01-31', 1)).toBe('2027-02-28');
    expect(shiftMonth('2028-03-31', -1)).toBe('2028-02-29');
  });
});
