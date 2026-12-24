import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { courseReport, examLineText, type ReportInput } from './reports';

const NOW = Date.parse('2026-12-02T10:00:00Z'); // Wednesday 12:00 in Jerusalem
/** An item with defaults; each test overrides what it is about. */
const item = (over: Partial<HomeItem>): HomeItem & { course_id: string } => ({
  id: Math.random().toString(36).slice(2),
  course_id: 'c',
  title: 'מטלה',
  kind: 'assignment',
  due_at: '2026-12-09T21:59:00Z',
  status: 'not_started',
  pre_connection: false,
  missing_since: null,
  source: 'moodle',
  is_manual_date: false,
  removed_at: null,
  ...over,
});
/** `done` practice sheets, all of them done. */
const sheets = (done: number) => Array.from({ length: done }, (_, i) => ({ id: `s${i}`, label: `דף ${i + 1}`, topic: null, done_at: '2026-11-30T10:00:00Z' }));
/** The input of an empty course; each test adds what it is about. */
const input = (over: Partial<ReportInput>): ReportInput => ({
  course: { id: 'c', name: 'קורס', code: null },
  items: [],
  sheets: [],
  exams: [],
  allocations: [],
  ...over,
});

describe('courseReport', () => {
  it('counts statuses, overdue open items, sheets, planned hours and the next deadline', () => {
    const r = courseReport(
      input({
        items: [
          item({ title: 'מאחרת', due_at: '2026-12-01T21:59:00Z' }),
          item({ title: 'הבאה', due_at: '2026-12-04T21:59:00Z', status: 'in_progress' }),
          item({ status: 'done' }),
          item({ status: 'not_relevant' }),
          item({ kind: 'quiz_open' }),
        ],
        sheets: sheets(2),
        allocations: [{ duration_minutes: 90 }, { duration_minutes: 30 }],
      }),
      NOW,
    );
    expect(r.byStatus).toEqual({ not_started: 1, in_progress: 1, done: 1, not_relevant: 1 });
    expect(r.overdueOpen.map((o) => o.title)).toEqual(['מאחרת']);
    expect(r).toMatchObject({ sheetsDone: 2, plannedMinutes: 120 });
    expect(r.nextDeadline?.title).toBe('הבאה');
  });

  it('names the practice that was done, newest first, with its topic', () => {
    const r = courseReport(
      input({
        sheets: [
          { id: 'a', label: 'תרגול 1', topic: 'גבולות', done_at: '2026-11-20T10:00:00Z' },
          { id: 'b', label: 'תרגול 2', topic: null, done_at: '2026-11-28T10:00:00Z' },
          { id: 'open', label: 'ישן', topic: null, done_at: null },
        ],
      }),
      NOW,
    );
    expect(r.sheetsDone).toBe(2);
    expect(r.practice).toEqual([
      { label: 'תרגול 2', topic: null },
      { label: 'תרגול 1', topic: 'גבולות' },
    ]);
  });

  it('scenario 12: three sheets done and an exam in five days', () => {
    const r = courseReport(input({ sheets: sheets(3), exams: [{ kind: 'moed_a', moed: 1, starts_at: '2026-12-07T07:00:00Z' }] }), NOW);
    expect(r.examLine).toBe('3 תרגולים שנעשו, 5 ימים למועד א׳');
  });

  it('says "היום" on exam day and names a missing exam', () => {
    expect(examLineText(1, { label: 'מועד א׳', days: 0 })).toBe('תרגול אחד שנעשה, מועד א׳ היום');
    expect(examLineText(2, null)).toBe('2 תרגולים שנעשו, אין מועד מבחן קרוב ידוע');
    expect(examLineText(0, null)).toBe('טרם נרשמו תרגולים, אין מועד מבחן קרוב ידוע');
    expect(examLineText(0, { label: 'מועד א׳', days: 1 })).toBe('טרם נרשמו תרגולים, יום אחד למועד א׳');
  });
});

describe('study hours in the report', () => {
  it('planned hours leave out missed time, and learned hours are what was marked done', () => {
    const r = courseReport(
      { course: { id: 'c1', name: 'פיזיקה', code: null }, items: [], sheets: [], exams: [], allocations: [{ duration_minutes: 90, outcome: 'done' }, { duration_minutes: 60, outcome: 'missed' }, { duration_minutes: 30, outcome: null }, { duration_minutes: 45 }] },
      Date.parse('2026-12-09T10:00:00Z'),
    );
    expect(r).toMatchObject({ plannedMinutes: 165, learnedMinutes: 90 });
  });
});
