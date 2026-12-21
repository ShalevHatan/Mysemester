import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { courseSummaries, daysUntilText, examLabel, searchSummaries, sortSummaries, type SummaryInput } from './course-summary';

const NOW = Date.parse('2026-12-02T10:00:00Z'); // Wednesday 12:00 in Jerusalem
/** An item with defaults; each test overrides what it is about. */
const item = (over: Partial<HomeItem> & { course_id: string }): HomeItem & { course_id: string } => ({
  id: Math.random().toString(36).slice(2),
  title: 'מטלה',
  kind: 'assignment',
  due_at: '2026-12-05T21:59:00Z',
  status: 'not_started',
  pre_connection: false,
  missing_since: null,
  source: 'moodle',
  is_manual_date: false,
  removed_at: null,
  ...over,
});

const input: SummaryInput = {
  courses: [
    { id: 'a', name: 'אלגוריתמים', code: '61761', color: '#111111', moodle_url: null },
    { id: 'b', name: 'בינה מלאכותית', code: null, color: '#222222', moodle_url: 'https://moodle27.braude.ac.il/course/view.php?name=x' },
  ],
  items: [
    item({ course_id: 'a', id: 'late', title: 'מאחרת', due_at: '2026-12-01T21:59:00Z' }),
    item({ course_id: 'a', id: 'soon', title: 'בקרוב' }),
    item({ course_id: 'a', status: 'done' }),
    item({ course_id: 'a', kind: 'quiz_open' }),
    item({ course_id: 'a', pre_connection: true, due_at: '2026-11-01T10:00:00Z' }),
    item({ course_id: 'b', id: 'b1', title: 'ב', due_at: '2026-12-20T21:59:00Z' }),
    // The student's own task, due first: not a submission.
    item({ course_id: 'b', id: 'b-task', title: 'לקרוא פרק 3', kind: 'task', source: 'manual', due_at: '2026-12-03T10:00:00Z' }),
  ],
  sheets: [
    { id: 's1', course_id: 'b', label: 'דף 1', topic: 'גבולות', done_at: '2026-11-25T10:00:00Z' },
    { id: 's2', course_id: 'b', label: 'דף 2', topic: 'נגזרות', done_at: '2026-11-30T10:00:00Z' },
    { id: 's3', course_id: 'b', label: 'דף 3', done_at: '2026-11-28T10:00:00Z' },
  ],
  exams: [
    { id: 'e0', course_id: 'b', kind: 'moed_a', moed: 1, starts_at: '2026-11-30T07:00:00Z', location: null },
    { id: 'e1', course_id: 'b', kind: 'moed_a', moed: 1, starts_at: '2026-12-07T07:00:00Z', location: 'M-218' },
    { id: 'e2', course_id: 'a', kind: 'midterm', moed: 2, starts_at: '2027-02-10T07:00:00Z', location: null },
  ],
};

describe('courseSummaries', () => {
  const [a, b] = courseSummaries(input, NOW);

  it('summarises state, the next open item (overdue first) and open items without quiz openings or pre-connection', () => {
    expect(a.state).toBe('דורש תשומת לב');
    expect(a.next).toMatchObject({ id: 'late', overdue: true });
    expect(a.openCount).toBe(2);
  });

  it('never takes a task for the next submission, nor counts it as an open one', () => {
    expect(b.next).toMatchObject({ id: 'b1' });
    expect(b.openCount).toBe(1);
  });

  it('counts the practice done, names the last one, and finds the next exam from today', () => {
    expect(b).toMatchObject({ state: 'בקצב', practiceCount: 3, examThisMonth: true });
    expect(b.lastPractice).toEqual({ label: 'דף 2', topic: 'נגזרות', doneAt: '2026-11-30T10:00:00Z' });
    expect(a).toMatchObject({ practiceCount: 0, lastPractice: null });
    expect(b.exam).toMatchObject({ id: 'e1', label: 'מועד א׳', days: 5, location: 'M-218' });
    expect(a.exam).toMatchObject({ label: 'בוחן אמצע — מועד ב׳', days: 70 });
    expect(a.examThisMonth).toBe(false);
  });

  it('lists all the practice done in the course, newest first', () => {
    expect(b.practice).toEqual([
      { id: 's2', label: 'דף 2', topic: 'נגזרות', doneAt: '2026-11-30T10:00:00Z' },
      { id: 's3', label: 'דף 3', topic: null, doneAt: '2026-11-28T10:00:00Z' },
      { id: 's1', label: 'דף 1', topic: 'גבולות', doneAt: '2026-11-25T10:00:00Z' },
    ]);
    expect(a.practice).toEqual([]);
  });
});

describe('sortSummaries and searchSummaries', () => {
  const rows = courseSummaries(input, NOW);

  it('sorts by any column, keeping empty values last in both directions', () => {
    expect(sortSummaries(rows, 'exam', 'ascending').map((r) => r.id)).toEqual(['b', 'a']);
    expect(sortSummaries(rows, 'exam', 'descending').map((r) => r.id)).toEqual(['a', 'b']);
    expect(sortSummaries(rows, 'sheets', 'descending').map((r) => r.id)).toEqual(['b', 'a']);
    expect(sortSummaries(rows, 'sheets', 'ascending').map((r) => r.id)).toEqual(['b', 'a']);
    expect(sortSummaries(rows, 'state', 'ascending').map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('searches by name and by code', () => {
    expect(searchSummaries(rows, 'בינה').map((r) => r.id)).toEqual(['b']);
    expect(searchSummaries(rows, '6176').map((r) => r.id)).toEqual(['a']);
    expect(searchSummaries(rows, '  ')).toHaveLength(2);
  });
});

describe('labels', () => {
  it('words exam kinds and days', () => {
    expect(examLabel({ kind: 'moed_b', moed: 2 })).toBe('מועד ב׳');
    expect(daysUntilText(0)).toBe('היום');
    expect(daysUntilText(1)).toBe('מחר');
    expect(daysUntilText(5)).toBe('בעוד 5 ימים');
  });
});
