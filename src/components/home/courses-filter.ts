import type { CourseState } from '@/domain/course-state';

/** The course-state axis. `all` is the default and never written to the URL. */
export const STATE_FILTERS = [
  { key: 'all', label: 'הכול' },
  { key: 'attention', label: 'דורש תשומת לב' },
  { key: 'ontrack', label: 'בקצב' },
] as const;
export type StateKey = (typeof STATE_FILTERS)[number]['key'];

/** The course state each filter key stands for. */
export const STATE_BY_KEY: Record<Exclude<StateKey, 'all'>, CourseState> = {
  attention: 'דורש תשומת לב',
  ontrack: 'בקצב',
};

/** Both axes: a course state, and "only courses with an exam in the coming month". */
export type CoursesFilter = { state: StateKey; examMonth: boolean };

export const NO_FILTER: CoursesFilter = { state: 'all', examMonth: false };

type Filterable = { state: CourseState; examThisMonth: boolean };

/** The URL is client input: only a known key passes. */
const isStateKey = (v: string | null): v is StateKey => STATE_FILTERS.some((f) => f.key === v);

/**
 * Reads the filter from the URL: `?filter=<state>&exam=month`.
 * The older single-axis `?filter=exam-month` (old links) still means "exam this month, any state".
 */
export function parseFilter(params: { get(name: string): string | null }): CoursesFilter {
  const raw = params.get('filter');
  if (raw === 'exam-month') return { state: 'all', examMonth: true };
  return { state: isStateKey(raw) ? raw : 'all', examMonth: params.get('exam') === 'month' };
}

/** Writes the filter into a copy of the search params, leaving any other params alone. */
export function writeFilter(params: URLSearchParams, filter: CoursesFilter): URLSearchParams {
  const next = new URLSearchParams(params);
  if (filter.state === 'all') next.delete('filter');
  else next.set('filter', filter.state);
  if (filter.examMonth) next.set('exam', 'month');
  else next.delete('exam');
  return next;
}

/** Whether the filter narrows anything down. */
export const isFiltered = (filter: CoursesFilter) => filter.state !== 'all' || filter.examMonth;

/** Whether a row passes both axes of the filter. */
export function matches(row: Filterable, filter: CoursesFilter): boolean {
  if (filter.examMonth && !row.examThisMonth) return false;
  return filter.state === 'all' || row.state === STATE_BY_KEY[filter.state];
}

/** How many rows each chip would show, counted within the other axis's current choice. */
export function filterCounts(rows: Filterable[], filter: CoursesFilter) {
  const state = Object.fromEntries(
    STATE_FILTERS.map((f) => [f.key, rows.filter((r) => matches(r, { ...filter, state: f.key })).length]),
  ) as Record<StateKey, number>;
  const examMonth = rows.filter((r) => matches(r, { ...filter, examMonth: true })).length;
  return { state, examMonth };
}
