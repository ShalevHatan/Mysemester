import { homeGroups, isDone, type HomeItem } from './assignment-status';
import { daysBetween, jerusalemDay } from './jerusalem-day';

export type SheetLike = { done_at: string | null; available_from: string };
export type CourseState = 'דורש תשומת לב' | 'מאחור בתרגולים' | 'בקצב';

const BEHIND_AT = 3;

/** `available_from` as a Jerusalem day: a plain date is used as is, a timestamp is converted. */
function availableDay(v: string): string {
  return v.includes('T') ? jerusalemDay(v) : v.slice(0, 10);
}

/** Attention if something is due today or overdue; behind with 3+ open sheets; else on pace. */
export function courseState({
  items,
  sheets,
  now,
}: {
  items: HomeItem[];
  sheets: SheetLike[];
  now: Date | number;
}): CourseState {
  const g = homeGroups(items, now);
  if (g.overdue.length > 0 || g.today.length > 0) return 'דורש תשומת לב';
  const today = jerusalemDay(new Date(now));
  const open = sheets.filter((s) => s.done_at === null && availableDay(s.available_from) <= today).length;
  return open >= BEHIND_AT ? 'מאחור בתרגולים' : 'בקצב';
}

/** The earliest open item (overdue included), never quiz_open, removed or pre_connection. */
export function nextDue(items: HomeItem[]): HomeItem | null {
  let best: HomeItem | null = null;
  for (const item of items) {
    if (item.kind === 'quiz_open' || isDone(item) || item.removed_at || item.pre_connection) continue;
    if (best === null || Date.parse(item.due_at) < Date.parse(best.due_at)) best = item;
  }
  return best;
}

export function sheetProgress(sheets: SheetLike[]): { done: number; total: number } {
  return { done: sheets.filter((s) => s.done_at !== null).length, total: sheets.length };
}

/** The earliest exam from today (Jerusalem) on, and how many calendar days away it is. */
export function nearestExam<E extends { starts_at: string }>(
  exams: E[],
  now: Date | number,
): { exam: E; days: number } | null {
  const today = jerusalemDay(new Date(now));
  let best: E | null = null;
  for (const exam of exams) {
    if (jerusalemDay(exam.starts_at) < today) continue;
    if (best === null || Date.parse(exam.starts_at) < Date.parse(best.starts_at)) best = exam;
  }
  return best ? { exam: best, days: daysBetween(today, jerusalemDay(best.starts_at)) } : null;
}
