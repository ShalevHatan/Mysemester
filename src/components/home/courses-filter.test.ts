import { describe, expect, it } from 'vitest';
import type { CourseState } from '@/domain/course-state';
import { filterCounts, isFiltered, matches, NO_FILTER, parseFilter, writeFilter } from './courses-filter';

/** A row with only what the filter reads. */
const row = (state: CourseState, examThisMonth = false) => ({ state, examThisMonth });
const ROWS = [
  row('דורש תשומת לב', true),
  row('דורש תשומת לב'),
  row('בקצב', true),
  row('בקצב'),
];
/** A query string as URLSearchParams. */
const params = (q: string) => new URLSearchParams(q);

describe('parseFilter', () => {
  it('defaults to everything', () => {
    expect(parseFilter(params(''))).toEqual(NO_FILTER);
    expect(parseFilter(params('filter=nonsense&exam=yes'))).toEqual(NO_FILTER);
  });

  it('reads both axes', () => {
    expect(parseFilter(params('filter=attention&exam=month'))).toEqual({ state: 'attention', examMonth: true });
    expect(parseFilter(params('filter=ontrack'))).toEqual({ state: 'ontrack', examMonth: false });
  });

  it('an old link to the removed "מאחור בתרגולים" filter shows everything', () => {
    expect(parseFilter(params('filter=behind'))).toEqual(NO_FILTER);
  });

  it('still understands the older ?filter=exam-month (old links)', () => {
    expect(parseFilter(params('filter=exam-month'))).toEqual({ state: 'all', examMonth: true });
  });
});

describe('writeFilter', () => {
  it('writes only what differs from the default and keeps other params', () => {
    expect(writeFilter(params('x=1'), NO_FILTER).toString()).toBe('x=1');
    expect(writeFilter(params('filter=exam-month'), { state: 'attention', examMonth: true }).toString()).toBe(
      'filter=attention&exam=month',
    );
    expect(writeFilter(params('filter=ontrack&exam=month'), NO_FILTER).toString()).toBe('');
  });

  it('round-trips through parseFilter', () => {
    const filter = { state: 'ontrack', examMonth: true } as const;
    expect(parseFilter(writeFilter(params(''), filter))).toEqual(filter);
  });
});

describe('matches and filterCounts', () => {
  it('combines the state with the exam toggle', () => {
    const filter = { state: 'attention', examMonth: true } as const;
    expect(ROWS.filter((r) => matches(r, filter))).toHaveLength(1);
    expect(isFiltered(filter)).toBe(true);
    expect(isFiltered(NO_FILTER)).toBe(false);
  });

  it('counts each chip within the other axis', () => {
    expect(filterCounts(ROWS, NO_FILTER)).toEqual({
      state: { all: 4, attention: 2, ontrack: 2 },
      examMonth: 2,
    });
    // With the exam toggle on, each chip counts only courses with an exam this month.
    expect(filterCounts(ROWS, { state: 'all', examMonth: true }).state).toEqual({ all: 2, attention: 1, ontrack: 1 });
    // With a state chosen, the toggle counts within it.
    expect(filterCounts(ROWS, { state: 'ontrack', examMonth: false }).examMonth).toBe(1);
  });
});
