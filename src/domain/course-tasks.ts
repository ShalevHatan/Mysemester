import { displayStatus, isDone, type DisplayStatus, type HomeItem } from './assignment-status';

/** One row of a course's "משימות": a Moodle or manual item, a quiz, or a task the student set. */
export type CourseTask<I extends HomeItem> = { type: 'assignment' | 'quiz' | 'task'; id: string; item: I; status: DisplayStatus };

/** A course's rows, open and done apart; see courseTasks. */
export type CourseTasks<I extends HomeItem> = {
  open: CourseTask<I>[];
  done: CourseTask<I>[];
  /** Open rows only. */
  counts: { all: number; assignments: number; quizzes: number };
};

/**
 * A course's tasks as one list: open assignments and quizzes by due date; done items go to
 * `done`. Quiz openings and removed items are left out; pre-connection items are never open.
 * Practice is not a task: it has its own log (practice-log.ts).
 */
export function courseTasks<I extends HomeItem>(items: I[], now: number): CourseTasks<I> {
  const row = (item: I): CourseTask<I> => ({
    type: item.kind === 'quiz_close' ? 'quiz' : item.kind === 'task' ? 'task' : 'assignment',
    id: item.id,
    item,
    status: displayStatus(item, now),
  });
  const listed = items
    .filter((i) => i.kind !== 'quiz_open' && !i.removed_at)
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  const open = listed.filter((i) => !isDone(i) && !i.pre_connection).map(row);
  const quizzes = open.filter((r) => r.type === 'quiz').length;
  return {
    open,
    done: listed.filter(isDone).map(row),
    counts: { all: open.length, assignments: open.length - quizzes, quizzes },
  };
}
