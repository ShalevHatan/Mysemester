import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { courseState, nearestExam, nextDue } from './course-state';

const NOW = new Date('2026-12-02T10:00:00Z');
let n = 0;
/** An item with defaults; each test overrides what it is about. */
function item(over: Partial<HomeItem>): HomeItem {
  n += 1;
  return {
    id: `i${n}`,
    course_id: 'c1',
    title: 't',
    kind: 'assignment',
    due_at: '2026-12-10T10:00:00Z',
    status: 'not_started',
    pre_connection: false,
    missing_since: null,
    source: 'moodle',
    is_manual_date: false,
    ...over,
  };
}
describe('courseState', () => {
  it('needs attention when something is due today', () => {
    expect(courseState({ items: [item({ due_at: '2026-12-02T15:00:00Z' })], now: NOW })).toBe('דורש תשומת לב');
  });
  it('needs attention when something is overdue', () => {
    expect(courseState({ items: [item({ due_at: '2026-12-01T10:00:00Z' })], now: NOW })).toBe('דורש תשומת לב');
  });
  it('nothing due today or overdue is on pace', () => {
    expect(courseState({ items: [], now: NOW })).toBe('בקצב');
  });
  it('ignores done, pre_connection and quiz_open items', () => {
    const items = [
      item({ due_at: '2026-12-01T10:00:00Z', status: 'done' }),
      item({ due_at: '2026-12-01T10:00:00Z', status: 'not_relevant' }),
      item({ due_at: '2026-11-01T10:00:00Z', pre_connection: true }),
      item({ due_at: '2026-12-02T15:00:00Z', kind: 'quiz_open' }),
    ];
    expect(courseState({ items, now: NOW })).toBe('בקצב');
  });
});

describe('nextDue', () => {
  it('returns the earliest open item, overdue first, skipping quiz_open, tasks, done, removed and pre_connection', () => {
    const want = item({ due_at: '2026-12-01T10:00:00Z' });
    const items = [
      item({ due_at: '2026-12-08T10:00:00Z' }),
      want,
      item({ due_at: '2026-11-01T10:00:00Z', kind: 'quiz_open' }),
      item({ due_at: '2026-11-01T10:00:00Z', status: 'done' }),
      item({ due_at: '2026-11-01T10:00:00Z', removed_at: '2026-11-02T00:00:00Z' }),
      item({ due_at: '2026-11-01T10:00:00Z', pre_connection: true }),
      item({ due_at: '2026-11-01T10:00:00Z', kind: 'task', source: 'manual' }),
    ];
    expect(nextDue(items)).toBe(want);
  });
  it('an item due exactly at now is still returned', () => {
    const x = item({ due_at: NOW.toISOString() });
    expect(nextDue([x])).toBe(x);
  });
  it('is null when nothing is open', () => {
    expect(nextDue([])).toBeNull();
    expect(nextDue([item({ kind: 'quiz_open' })])).toBeNull();
  });
});

describe('nearestExam', () => {
  const ex = (id: string, starts_at: string) => ({ id, starts_at });
  it('picks the earliest exam from today on, with the day count', () => {
    const r = nearestExam([ex('b', '2026-12-20T07:00:00Z'), ex('a', '2026-12-05T07:00:00Z'), ex('old', '2026-11-30T07:00:00Z')], NOW);
    expect(r?.exam.id).toBe('a');
    expect(r?.days).toBe(3);
  });
  it('an exam earlier today (Jerusalem day) counts as 0 days', () => {
    expect(nearestExam([ex('a', '2026-12-02T05:00:00Z')], NOW)?.days).toBe(0);
  });
  it('is null when none upcoming', () => {
    expect(nearestExam([], NOW)).toBeNull();
    expect(nearestExam([ex('old', '2026-11-30T07:00:00Z')], NOW)).toBeNull();
  });
});
