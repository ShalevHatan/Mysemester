import { describe, expect, it } from 'vitest';
import { busyEvents, calendarWeek, type CalendarInput } from './calendar-view';
import { monthDays, weekDays } from './calendar';

const days = weekDays('2026-12-09');
const base: CalendarInput = {
  courses: [{ id: 'c1', name: 'פיזיקה', color: '#123456' }],
  sessions: [
    // 10:00-12:00 Jerusalem (UTC+2 in December).
    { id: 's1', course_id: 'c1', starts_at: '2026-12-08T08:00:00Z', ends_at: '2026-12-08T10:00:00Z', session_type: 'lecture', room: 'M-218', cancelled: false },
    { id: 's2', course_id: 'c1', starts_at: '2026-12-09T08:00:00Z', ends_at: '2026-12-09T10:00:00Z', session_type: 'lecture', room: null, cancelled: true },
  ],
  exams: [],
  blocks: [{ id: 'b1', title: 'עבודה', start_date: '2026-12-06', start_time: '16:00', end_time: '20:00', repeats_weekly: true, repeat_until: '2027-01-31' }],
  exceptions: [],
  allocations: [
    { id: 'a1', day: '2026-12-08', duration_minutes: 90, start_time: '13:00:00', course_id: null, assignment_id: 'm1', practice_sheet_id: null },
    { id: 'a2', day: '2026-12-08', duration_minutes: 60, start_time: null, course_id: null, assignment_id: null, practice_sheet_id: 'p1' },
    { id: 'a3', day: '2026-12-10', duration_minutes: 120, start_time: null, course_id: null, assignment_id: 'm1', practice_sheet_id: null },
  ],
  assignments: [{ id: 'm1', course_id: 'c1', title: 'תרגיל 3', kind: 'assignment', due_at: '2026-12-10T21:59:00Z', status: 'not_started', removed_at: null }],
  sheets: [{ id: 'p1', course_id: 'c1', label: 'דף 2', done_at: null }],
};

describe('calendarWeek', () => {
  const week = calendarWeek(base, days, '2026-12-07');

  it('shows sessions in local time with their kind and source, and skips cancelled ones', () => {
    const s = week.events.filter((e) => e.kind === 'session');
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ date: '2026-12-08', start: '10:00', end: '12:00', title: 'פיזיקה', meta: 'הרצאה · M-218 · ידיעון' });
  });

  it('expands the weekly block on its weekday', () => {
    expect(week.events.filter((e) => e.kind === 'block').map((e) => e.date)).toEqual(['2026-12-06']);
  });

  it('puts timed study on the grid and untimed study in its own list', () => {
    expect(week.events.find((e) => e.kind === 'study')).toMatchObject({ start: '13:00', end: '14:30', title: 'תרגיל 3', allocationId: 'a1' });
    expect(week.untimed.map((u) => [u.day, u.title, u.minutes])).toEqual([
      ['2026-12-08', 'דף 2 · פיזיקה', 60],
      ['2026-12-10', 'תרגיל 3', 120],
    ]);
  });

  it('sums each day once, timed and untimed', () => {
    expect(week.totals['2026-12-08']).toBe(150);
    expect(week.totals['2026-12-10']).toBe(120);
    expect(week.totals['2026-12-09']).toBe(0);
  });

  it('marks a due date as a point, never as busy time', () => {
    const due = week.events.find((e) => e.kind === 'due')!;
    expect(due).toMatchObject({ date: '2026-12-10', start: '23:59', end: '23:59', meta: 'הגשה · פיזיקה' });
    expect(busyEvents(week).some((e) => e.kind === 'due')).toBe(false);
  });

  it('says whether a due item is already done', () => {
    expect(week.events.find((e) => e.kind === 'due')!.done).toBe(false);
    for (const status of ['done', 'not_relevant']) {
      const w = calendarWeek({ ...base, assignments: [{ ...base.assignments[0], status }] }, days, '2026-12-07');
      expect(w.events.find((e) => e.kind === 'due')!.done).toBe(true);
    }
  });

  it('names a lecture to catch up on, with its detail and course', () => {
    const w = calendarWeek(
      {
        ...base,
        allocations: [
          { id: 'l1', day: '2026-12-08', duration_minutes: 60, start_time: '18:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null, kind: 'lecture', note: 'הרצאה 5' },
          { id: 'l2', day: '2026-12-09', duration_minutes: 60, start_time: null, course_id: 'c1', assignment_id: null, practice_sheet_id: null, kind: 'lecture', note: null },
          { id: 'n1', day: '2026-12-10', duration_minutes: 60, start_time: '10:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null, kind: 'study', note: 'פרק 3' },
        ],
      },
      days,
      '2026-12-07',
    );
    expect(w.events.find((e) => e.allocationId === 'l1')).toMatchObject({ title: 'השלמת הרצאה · הרצאה 5 · פיזיקה', meta: 'השלמת הרצאה' });
    expect(w.untimed.find((u) => u.id === 'l2')?.title).toBe('השלמת הרצאה · פיזיקה');
    expect(w.events.find((e) => e.allocationId === 'n1')).toMatchObject({ title: 'פיזיקה · פרק 3', meta: 'זמן למידה' });
  });

  it('calls the due date of a task "משימה"', () => {
    const w = calendarWeek({ ...base, assignments: [{ ...base.assignments[0], kind: 'task' }] }, days, '2026-12-07');
    expect(w.events.find((e) => e.kind === 'due')!.meta).toBe('משימה · פיזיקה');
  });

  it('works for any run of days, such as a whole month', () => {
    const month = calendarWeek(base, monthDays('2026-12'), '2026-12-07');
    expect(month.days).toHaveLength(35);
    expect(month.events.filter((e) => e.kind === 'block').length).toBeGreaterThan(3);
  });

  it('a finished target leaves the totals of today and later, not of past days', () => {
    const done = { ...base, assignments: [{ ...base.assignments[0], status: 'done' }] };
    const w = calendarWeek(done, days, '2026-12-09');
    expect(w.totals['2026-12-08']).toBe(150); // past: the plan as it was
    expect(w.totals['2026-12-10']).toBe(0);
  });
});
