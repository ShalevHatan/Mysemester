import { describe, expect, it } from 'vitest';
import { busyEvents, calendarWeek, hiddenSessions, isSessionHidden, makeupDays, makeupSuggestions, planLinkLabel, weekPlan, type CalendarInput, type SessionHide } from './calendar-view';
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
    expect(week.events.find((e) => e.kind === 'study')).toMatchObject({ start: '13:00', end: '14:30', title: 'תרגיל 3 · פיזיקה', allocationId: 'a1' });
    expect(week.untimed.map((u) => [u.day, u.title, u.minutes])).toEqual([
      ['2026-12-08', 'דף 2 · פיזיקה', 60],
      ['2026-12-10', 'תרגיל 3 · פיזיקה', 120],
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

  it('gives study time its course and its task apart, the topic included', () => {
    const w = calendarWeek(
      {
        ...base,
        allocations: [
          ...base.allocations,
          { id: 'l1', day: '2026-12-09', duration_minutes: 60, start_time: '18:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null, kind: 'lecture', note: 'הרצאה 5' },
          { id: 'n1', day: '2026-12-10', duration_minutes: 60, start_time: '10:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null, kind: 'study', note: 'פרק 3' },
          { id: 'n2', day: '2026-12-10', duration_minutes: 60, start_time: null, course_id: 'c1', assignment_id: null, practice_sheet_id: null, kind: 'study', note: null },
          { id: 'm2', day: '2026-12-11', duration_minutes: 60, start_time: null, course_id: null, assignment_id: 'm1', practice_sheet_id: null, note: 'שאלה 2' },
        ],
      },
      days,
      '2026-12-07',
    );
    const of = (id: string) => w.events.find((e) => e.allocationId === id) ?? w.untimed.find((u) => u.id === id);
    expect(of('a1')).toMatchObject({ course: 'פיזיקה', task: 'תרגיל 3' });
    expect(of('a2')).toMatchObject({ course: 'פיזיקה', task: 'דף 2' });
    expect(of('l1')).toMatchObject({ course: 'פיזיקה', task: 'השלמת הרצאה · הרצאה 5' });
    expect(of('n1')).toMatchObject({ course: 'פיזיקה', task: 'פרק 3' });
    expect(of('n2')).toMatchObject({ course: 'פיזיקה', task: 'למידה כללית' });
    expect(of('m2')).toMatchObject({ course: 'פיזיקה', task: 'תרגיל 3 · שאלה 2' });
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

describe('an item due on the day with no hour', () => {
  const input = { ...base, assignments: [{ ...base.assignments[0], due_has_time: false }] };
  const due = calendarWeek(input, days, '2026-12-07').events.find((e) => e.kind === 'due')!;

  it('is an all-day marker on its Jerusalem day, not a point at 23:59', () => {
    expect(due).toMatchObject({ date: '2026-12-10', start: '00:00', end: '00:00', allDay: true });
  });

  it('comes first in its day', () => {
    const day = calendarWeek(
      { ...input, sessions: [{ ...base.sessions[0], starts_at: '2026-12-10T06:00:00Z', ends_at: '2026-12-10T08:00:00Z' }] },
      days,
      '2026-12-07',
    ).events.filter((e) => e.date === '2026-12-10');
    expect(day[0].kind).toBe('due');
  });

  it('an item with an hour is not all-day', () => {
    const timed = calendarWeek(base, days, '2026-12-07').events.find((e) => e.kind === 'due')!;
    expect(timed.allDay).toBeUndefined();
    expect(timed.start).toBe('23:59');
  });
});

describe('class sessions removed from the calendar', () => {
  // A lecture every Tuesday 10:00-12:00 Jerusalem; 2027-03-30 is after the clock change (UTC+3).
  const lecture = (id: string, starts_at: string, ends_at: string) => ({ id, course_id: 'c1', starts_at, ends_at, session_type: 'lecture', room: null, cancelled: false });
  const sessions = [
    lecture('w1', '2026-12-08T08:00:00Z', '2026-12-08T10:00:00Z'),
    lecture('w2', '2026-12-15T08:00:00Z', '2026-12-15T10:00:00Z'),
    lecture('dst', '2027-03-30T07:00:00Z', '2027-03-30T09:00:00Z'),
    // The same course on the same day: a tutorial at 10:00, and a lecture at 14:00.
    { ...lecture('tut', '2026-12-08T08:00:00Z', '2026-12-08T10:00:00Z'), session_type: 'tutorial' },
    lecture('late', '2026-12-08T12:00:00Z', '2026-12-08T14:00:00Z'),
  ];
  const rule: SessionHide = { id: 'h1', course_id: 'c1', session_type: 'lecture', weekday: 2, start_time: '10:00:00', on_date: null };
  const shown = (hides: SessionHide[], from: string) =>
    calendarWeek({ ...base, sessions, sessionHides: hides }, weekDays(from), '2026-12-07')
      .events.filter((e) => e.kind === 'session')
      .map((e) => e.id);

  it('a single meeting is removed and the rest of the series stays', () => {
    const one = [{ ...rule, on_date: '2026-12-08' }];
    expect(shown(one, '2026-12-09')).toEqual(['s:tut', 's:late']);
    expect(shown(one, '2026-12-16')).toEqual(['s:w2']);
  });

  it('a series is removed in every week, also after the clock change', () => {
    expect(shown([rule], '2026-12-09')).toEqual(['s:tut', 's:late']);
    expect(shown([rule], '2026-12-16')).toEqual([]);
    expect(shown([rule], '2027-03-30')).toEqual([]);
  });

  it('another type, hour or course at the same time is not removed', () => {
    expect(isSessionHidden(sessions[3], [rule])).toBe(false);
    expect(isSessionHidden(sessions[4], [rule])).toBe(false);
    expect(isSessionHidden({ ...sessions[0], course_id: 'c2' }, [rule])).toBe(false);
    expect(isSessionHidden(sessions[0], [rule])).toBe(true);
  });

  it('a removed session is no longer busy time', () => {
    const busy = (hides: SessionHide[]) => busyEvents(calendarWeek({ ...base, sessions, sessionHides: hides }, days, '2026-12-07')).filter((e) => e.kind === 'session');
    expect(busy([])).toHaveLength(3);
    expect(busy([rule])).toHaveLength(2);
  });

  it('a session carries what is needed to remove it', () => {
    const e = calendarWeek({ ...base, sessions }, days, '2026-12-07').events.find((x) => x.id === 's:w1')!;
    expect(e.session).toEqual({ courseId: 'c1', sessionType: 'lecture', date: '2026-12-08', start: '10:00' });
    expect(e).toMatchObject({ date: '2026-12-08', start: '10:00' });
  });

  it('lists the removals in words, whole series first', () => {
    const list = hiddenSessions({ courses: base.courses, sessionHides: [{ ...rule, id: 'h2', on_date: '2026-12-08' }, rule] });
    expect(list).toEqual([
      { id: 'h1', label: 'הרצאה · פיזיקה · יום ג׳ 10:00 · כל המפגשים', color: '#123456' },
      { id: 'h2', label: 'הרצאה · פיזיקה · יום ג׳ 10:00 · המפגש של 8.12', color: '#123456' },
    ]);
  });
});

describe('a class meeting the student moved', () => {
  // A lecture every Tuesday 10:00-12:00 Jerusalem; the one of 8.12 was dragged to Thursday 14:30.
  const lecture = { id: 'w1', course_id: 'c1', starts_at: '2026-12-08T08:00:00Z', ends_at: '2026-12-08T10:00:00Z', session_type: 'lecture', room: 'M-218', cancelled: false };
  const next = { ...lecture, id: 'w2', starts_at: '2026-12-15T08:00:00Z', ends_at: '2026-12-15T10:00:00Z' };
  const move: SessionHide = { id: 'm1', course_id: 'c1', session_type: 'lecture', weekday: 2, start_time: '10:00:00', on_date: '2026-12-08', new_date: '2026-12-10', new_start_time: '14:30:00', new_end_time: '16:30:00' };
  const sessionsOn = (shownDays: string[], hides: SessionHide[] = [move]) =>
    calendarWeek({ ...base, sessions: [lecture, next], sessionHides: hides }, shownDays, '2026-12-07').events.filter((e) => e.kind === 'session');

  it('shows where the student put it, marked as moved; the other weeks stay', () => {
    expect(sessionsOn(days)).toEqual([expect.objectContaining({ id: 's:w1', date: '2026-12-10', start: '14:30', end: '16:30', meta: 'הרצאה · M-218 · ידיעון · הוזז', moved: true })]);
    expect(sessionsOn(weekDays('2026-12-16'))).toEqual([expect.objectContaining({ id: 's:w2', date: '2026-12-15', start: '10:00', meta: 'הרצאה · M-218 · ידיעון' })]);
    expect(sessionsOn(weekDays('2026-12-16'))[0].moved).toBeUndefined();
  });

  it('is still named as the Yedion has it, for the next move or a removal', () => {
    expect(sessionsOn(days)[0].session).toEqual({ courseId: 'c1', sessionType: 'lecture', date: '2026-12-08', start: '10:00' });
  });

  it('is busy where it is now, and its own hours are free', () => {
    const busy = busyEvents(calendarWeek({ ...base, sessions: [lecture], sessionHides: [move] }, days, '2026-12-07')).filter((e) => e.kind === 'session');
    expect(busy).toMatchObject([{ date: '2026-12-10', start: '14:30', end: '16:30' }]);
  });

  it('is found on its new day alone, and not on its own', () => {
    expect(sessionsOn(['2026-12-10'])).toHaveLength(1);
    expect(sessionsOn(['2026-12-08'])).toHaveLength(0);
  });

  it('is not listed among the removals', () => {
    expect(hiddenSessions({ courses: base.courses, sessionHides: [move] })).toEqual([]);
    expect(isSessionHidden(lecture, [move])).toBe(false);
  });

  it('a removed series still hides a meeting that was moved', () => {
    expect(sessionsOn(days, [move, { ...move, id: 'h1', on_date: null, new_date: null, new_start_time: null, new_end_time: null }])).toEqual([]);
  });
});

describe('weekPlan', () => {
  const two: CalendarInput = {
    ...base,
    courses: [...base.courses, { id: 'c2', name: 'אלגברה', color: '#654321' }],
    allocations: [
      { id: 'x1', day: '2026-12-08', duration_minutes: 90, start_time: '15:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null, note: 'פרק 3' },
      { id: 'x2', day: '2026-12-08', duration_minutes: 60, start_time: '09:00:00', course_id: 'c2', assignment_id: null, practice_sheet_id: null, note: 'וקטורים' },
      { id: 'x3', day: '2026-12-08', duration_minutes: 90, start_time: '17:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null, note: 'פרק 3' },
      { id: 'x4', day: '2026-12-08', duration_minutes: 30, start_time: null, course_id: 'c1', assignment_id: null, practice_sheet_id: null, note: 'פרק 4' },
      { id: 'x5', day: '2026-12-08', duration_minutes: 60, start_time: '11:00:00', course_id: 'c2', assignment_id: null, practice_sheet_id: null, note: 'מטריצות' },
    ],
  };
  const plan = weekPlan(calendarWeek(two, days, '2026-12-07'));

  it('lists only days with study, each with its total', () => {
    expect(plan.map((d) => [d.day, d.minutes])).toEqual([['2026-12-08', 330]]);
  });

  it('gives each row what its edit dialog needs: the allocation, its full title and its topic', () => {
    const rows = plan[0].courses[1].rows;
    expect(rows.map((r) => [r.allocationId, r.note])).toEqual([
      ['x1', 'פרק 3'],
      ['x3', 'פרק 3'],
      ['x4', 'פרק 4'],
    ]);
    expect(rows[0].title).toBe('פיזיקה · פרק 3');
  });

  it('groups a day by course in the order of their first hour, timed rows first', () => {
    const [day] = plan;
    expect(day.courses.map((c) => [c.name, c.minutes])).toEqual([
      ['אלגברה', 120],
      ['פיזיקה', 210],
    ]);
    expect(day.courses[1].rows.map((r) => [r.start, r.end, r.task, r.continued])).toEqual([
      ['15:00', '16:30', 'פרק 3', false],
      ['17:00', '18:30', 'פרק 3', true],
      [null, null, 'פרק 4', false],
    ]);
  });
});

describe('study time that was marked', () => {
  const marked: CalendarInput = {
    ...base,
    allocations: [
      { id: 'k1', day: '2026-12-08', duration_minutes: 90, start_time: '13:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null, outcome: 'done' },
      { id: 'k2', day: '2026-12-08', duration_minutes: 60, start_time: '15:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null, outcome: 'missed' },
      { id: 'k3', day: '2026-12-08', duration_minutes: 120, start_time: null, course_id: 'c1', assignment_id: null, practice_sheet_id: null, outcome: 'missed' },
      { id: 'k4', day: '2026-12-08', duration_minutes: 60, start_time: '18:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null },
    ],
    // k2's make-up lies outside the week shown; k3 has none.
    makeups: [{ makeup_of: 'k2', day: '2026-12-17', start_time: '14:15:00' }],
  };
  const week = calendarWeek(marked, days, '2026-12-09');
  const study = (id: string) => week.events.find((e) => e.allocationId === id)!;

  it('carries the mark, and says it in the words a screen reader hears', () => {
    expect([study('k1').outcome, study('k2').outcome, study('k4').outcome]).toEqual(['done', 'missed', null]);
    expect(study('k1').meta).toBe('זמן למידה · למדתי');
    expect(study('k2').meta).toBe('זמן למידה · לא הספקתי');
    expect(study('k4').meta).toBe('זמן למידה');
    expect(week.untimed[0]).toMatchObject({ id: 'k3', outcome: 'missed', makeup: null });
  });

  it('reads where missed time went from the make-up itself, also outside the days shown', () => {
    expect(study('k2').makeup).toEqual({ day: '2026-12-17', start: '14:15' });
    expect(study('k1').makeup).toBeNull();
  });

  it('missed time is not in the way of anything', () => {
    expect(busyEvents(week).map((e) => e.allocationId).filter(Boolean)).toEqual(['k1', 'k4']);
  });

  it('missed time is not in the day\'s total', () => {
    expect(week.totals['2026-12-08']).toBe(150);
  });

  it('the week card counts what was learned out of everything the day shows, once something is marked', () => {
    const [day] = weekPlan(week);
    expect(day).toMatchObject({ minutes: 150, marked: true, learnedMinutes: 90, shownMinutes: 330 });
    expect(day.courses[0].rows.map((r) => [r.allocationId, r.outcome])).toEqual([['k1', 'done'], ['k2', 'missed'], ['k4', null], ['k3', 'missed']]);
    expect(day.courses[0].rows[1].makeup).toEqual({ day: '2026-12-17', start: '14:15' });
    const [plain] = weekPlan(calendarWeek(base, days, '2026-12-07'));
    expect(plain).toMatchObject({ marked: false });
  });
});

describe('makeupSuggestions', () => {
  it('looks from tomorrow through seven days ahead', () => {
    expect(makeupDays('2026-12-24')).toEqual(['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  });

  const ahead = makeupDays('2026-12-07');
  const input: CalendarInput = {
    ...base,
    blocks: [],
    allocations: [],
    assignments: [],
    sheets: [],
    // Tuesday 8.12: a lecture 10:00-12:00. Wednesday 9.12: a cancelled one.
  };
  const suggest = (i: CalendarInput, minutes = 60) => makeupSuggestions(calendarWeek(i, ahead, '2026-12-07'), minutes).map((s) => `${s.date} ${s.start}`);

  it('on a day with a class, only from two and a half hours after it; a cancelled class does not count', () => {
    expect(suggest(input)).toEqual(['2026-12-08 14:30', '2026-12-09 08:00', '2026-12-10 08:00']);
  });

  it('a class the student removed does not count, and one they moved counts where it is now', () => {
    const removed: SessionHide = { id: 'h1', course_id: 'c1', session_type: 'lecture', weekday: 2, start_time: '10:00:00', on_date: '2026-12-08' };
    expect(suggest({ ...input, sessionHides: [removed] })[0]).toBe('2026-12-08 08:00');
    const moved: SessionHide = { ...removed, new_date: '2026-12-10', new_start_time: '08:00:00', new_end_time: '10:00:00' };
    expect(suggest({ ...input, sessionHides: [moved] })).toEqual(['2026-12-08 08:00', '2026-12-09 08:00', '2026-12-10 12:30']);
  });

  it('an exam with no end hour takes the rest of its day; other study time is busy, missed time is not', () => {
    const i: CalendarInput = {
      ...input,
      sessions: [],
      exams: [{ id: 'e1', course_id: 'c1', kind: 'moed_a', moed: 1, starts_at: '2026-12-08T07:00:00Z', ends_at: null, location: null }],
      allocations: [
        { id: 'k1', day: '2026-12-09', duration_minutes: 60, start_time: '08:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null },
        { id: 'k2', day: '2026-12-10', duration_minutes: 60, start_time: '08:00:00', course_id: 'c1', assignment_id: null, practice_sheet_id: null, outcome: 'missed' },
      ],
    };
    // 8.12: 08:00-09:00 is free before the 09:00 exam, and nothing after it.
    expect(suggest(i, 60)).toEqual(['2026-12-08 08:00', '2026-12-09 09:00', '2026-12-10 08:00']);
    expect(suggest(i, 90)[0]).toBe('2026-12-09 09:00');
  });
});

describe('planLinkLabel: the name of the week card\'s link to the calendar', () => {
  it('on Sunday the seven days are this week', () => {
    // 2026-12-06 is a Sunday; the card's last day is Saturday the 12th.
    expect(planLinkLabel('2026-12-12', '2026-12-06')).toBe('לתכנון השבוע');
  });

  it('on any other day the last day is in next week', () => {
    expect(planLinkLabel('2026-12-15', '2026-12-09')).toBe('לתכנון השבוע הבא');
    expect(planLinkLabel('2026-12-18', '2026-12-12')).toBe('לתכנון השבוע הבא');
  });
});
