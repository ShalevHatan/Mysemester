import { displayStatus, isDone, type DisplayStatus, type HomeItem } from './assignment-status';

export type SheetTask = { id: string; done_at: string | null };

/** One row of a course's "משימות": a Moodle or manual item, a quiz, or a practice sheet. */
export type CourseTask<I extends HomeItem, S extends SheetTask> =
  | { type: 'assignment' | 'quiz'; id: string; item: I; status: DisplayStatus }
  | { type: 'sheet'; id: string; sheet: S };

export type CourseTasks<I extends HomeItem, S extends SheetTask> = {
  open: CourseTask<I, S>[];
  done: CourseTask<I, S>[];
  /** Open rows only. Quizzes count with the assignments. */
  counts: { all: number; assignments: number; sheets: number };
};

/**
 * A course's tasks as one list: open assignments and quizzes by due date, then open practice
 * sheets in the order given. Done items and closed sheets go to `done`. Quiz openings and removed
 * items are left out; pre-connection items are never open.
 */
export function courseTasks<I extends HomeItem, S extends SheetTask>(items: I[], sheets: S[], now: number): CourseTasks<I, S> {
  const itemRow = (item: I): CourseTask<I, S> => ({
    type: item.kind === 'quiz_close' ? 'quiz' : 'assignment',
    id: item.id,
    item,
    status: displayStatus(item, now),
  });
  const sheetRow = (sheet: S): CourseTask<I, S> => ({ type: 'sheet', id: sheet.id, sheet });

  const listed = items
    .filter((i) => i.kind !== 'quiz_open' && !i.removed_at)
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  const openItems = listed.filter((i) => !isDone(i) && !i.pre_connection);
  const openSheets = sheets.filter((s) => s.done_at === null);

  return {
    open: [...openItems.map(itemRow), ...openSheets.map(sheetRow)],
    done: [...listed.filter(isDone).map(itemRow), ...sheets.filter((s) => s.done_at !== null).map(sheetRow)],
    counts: { all: openItems.length + openSheets.length, assignments: openItems.length, sheets: openSheets.length },
  };
}
