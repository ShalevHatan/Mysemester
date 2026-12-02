import { homeGroups, isDone, type HomeItem } from './assignment-status';
import { daysBetween, jerusalemDay } from './jerusalem-day';

export type CourseState = 'דורש תשומת לב' | 'בקצב';

/** Attention if something is due today or overdue; else on pace. */
export function courseState({ items, now }: { items: HomeItem[]; now: Date | number }): CourseState {
  const g = homeGroups(items, now);
  return g.overdue.length > 0 || g.today.length > 0 ? 'דורש תשומת לב' : 'בקצב';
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
