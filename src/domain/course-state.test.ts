import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { courseState, nearestExam, nextDue, sheetProgress } from './course-state';

const NOW = new Date('2026-12-02T10:00:00Z');
let n = 0;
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
const sheet = (done_at: string | null, available_from = '2026-11-20') => ({ done_at, available_from });
const open3 = [sheet(null), sheet(null), sheet(null)];

describe('courseState', () => {
  it('needs attention when something is due today', () => {
    expect(courseState({ items: [item({ due_at: '2026-12-02T15:00:00Z' })], sheets: [], now: NOW })).toBe('דורש תשומת לב');
  });
  it('needs attention when something is overdue', () => {
    expect(courseState({ items: [item({ due_at: '2026-12-01T10:00:00Z' })], sheets: [], now: NOW })).toBe('דורש תשומת לב');
  });
  it('attention wins over sheets', () => {
    expect(courseState({ items: [item({ due_at: '2026-12-01T10:00:00Z' })], sheets: open3, now: NOW })).toBe('דורש תשומת לב');
  });
  it('is behind with 3+ open available sheets', () => {
    expect(courseState({ items: [], sheets: open3, now: NOW })).toBe('מאחור בתרגולים');
  });
  it('two open sheets is on pace', () => {
    expect(courseState({ items: [], sheets: [sheet(null), sheet(null)], now: NOW })).toBe('בקצב');
  });
  it('done and not-yet-available sheets are not open', () => {
    const sheets = [sheet(null), sheet(null), sheet('2026-11-25T00:00:00Z'), sheet(null, '2026-12-03')];
    expect(courseState({ items: [], sheets, now: NOW })).toBe('בקצב');
  });
  it('a sheet available today is open', () => {
    expect(courseState({ items: [], sheets: [sheet(null, '2026-12-02'), sheet(null), sheet(null)], now: NOW })).toBe('מאחור בתרגולים');
  });
  it('ignores done, pre_connection and quiz_open items', () => {
    const items = [
      item({ due_at: '2026-12-01T10:00:00Z', status: 'done' }),
      item({ due_at: '2026-12-01T10:00:00Z', status: 'not_relevant' }),
      item({ due_at: '2026-11-01T10:00:00Z', pre_connection: true }),
      item({ due_at: '2026-12-02T15:00:00Z', kind: 'quiz_open' }),
    ];
    expect(courseState({ items, sheets: [], now: NOW })).toBe('בקצב');
  });
});

describe('nextDue', () => {
  it('returns the earliest open item, overdue first, skipping quiz_open, done, removed and pre_connection', () => {
    const want = item({ due_at: '2026-12-01T10:00:00Z' });
    const items = [
      item({ due_at: '2026-12-08T10:00:00Z' }),
      want,
      item({ due_at: '2026-11-01T10:00:00Z', kind: 'quiz_open' }),
      item({ due_at: '2026-11-01T10:00:00Z', status: 'done' }),
      item({ due_at: '2026-11-01T10:00:00Z', removed_at: '2026-11-02T00:00:00Z' }),
      item({ due_at: '2026-11-01T10:00:00Z', pre_connection: true }),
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

describe('courseState available_from formats', () => {
  it('accepts a date or a timestamp', () => {
    const sheets = [
      { done_at: null, available_from: '2026-12-02' },
      { done_at: null, available_from: '2026-12-01T22:00:00Z' }, // 2.12 00:00 Jerusalem
      { done_at: null, available_from: '2026-12-02T22:00:00Z' }, // 3.12 Jerusalem: not yet
    ];
    expect(courseState({ items: [], sheets, now: NOW })).toBe('בקצב');
    expect(courseState({ items: [], sheets: [...sheets, { done_at: null, available_from: '2026-11-01' }], now: NOW })).toBe('מאחור בתרגולים');
  });
});

describe('sheetProgress', () => {
  it('counts done over total', () => {
    expect(sheetProgress([sheet('x'), sheet(null), sheet('y')])).toEqual({ done: 2, total: 3 });
    expect(sheetProgress([])).toEqual({ done: 0, total: 0 });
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
