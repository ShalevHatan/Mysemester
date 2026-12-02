import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { courseReport, examLineText, termTotals, type ReportInput } from './reports';

const NOW = Date.parse('2026-12-02T10:00:00Z'); // Wednesday 12:00 in Jerusalem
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
const sheets = (done: number, total: number) =>
  Array.from({ length: total }, (_, i) => ({ id: `s${i}`, done_at: i < done ? '2026-11-30T10:00:00Z' : null }));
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
        sheets: sheets(1, 2),
        allocations: [{ duration_minutes: 90 }, { duration_minutes: 30 }],
      }),
      NOW,
    );
    expect(r.byStatus).toEqual({ not_started: 1, in_progress: 1, done: 1, not_relevant: 1 });
    expect(r.overdueOpen.map((o) => o.title)).toEqual(['מאחרת']);
    expect(r).toMatchObject({ sheetsDone: 1, sheetsTotal: 2, sheetsOpen: 1, plannedMinutes: 120 });
    expect(r.nextDeadline?.title).toBe('הבאה');
  });

  it('scenario 12: three open sheets and an exam in five days', () => {
    const r = courseReport(input({ sheets: sheets(0, 3), exams: [{ kind: 'moed_a', moed: 1, starts_at: '2026-12-07T07:00:00Z' }] }), NOW);
    expect(r.examLine).toBe('3 דפים פתוחים, 5 ימים למועד א׳');
  });

  it('says "היום" on exam day and names a missing exam', () => {
    expect(examLineText(1, { label: 'מועד א׳', days: 0 })).toBe('דף אחד פתוח, מועד א׳ היום');
    expect(examLineText(2, null)).toBe('2 דפים פתוחים, אין מועד מבחן קרוב ידוע');
    expect(examLineText(0, null, 0)).toBe('טרם הוזנו דפי תרגול, אין מועד מבחן קרוב ידוע');
    expect(examLineText(0, { label: 'מועד א׳', days: 3 }, 4)).toBe('אין דפים פתוחים, 3 ימים למועד א׳');
  });
});

describe('termTotals (scenario 10)', () => {
  it('1 of 2 and 3 of 8 make 4 of 10; an empty course adds nothing', () => {
    const reports = [
      courseReport(input({ course: { id: 'a', name: 'א', code: null }, sheets: sheets(1, 2) }), NOW),
      courseReport(input({ course: { id: 'b', name: 'ב', code: null }, sheets: sheets(3, 8) }), NOW),
      courseReport(input({ course: { id: 'e', name: 'ריק', code: null } }), NOW),
    ];
    expect(termTotals(reports).practice).toBe('4 מתוך 10');
  });

  it('with no sheets at all: "טרם הוזנו דפי תרגול"', () => {
    expect(termTotals([courseReport(input({}), NOW)]).practice).toBe('טרם הוזנו דפי תרגול');
  });
});
