/** All the log needs of a practice sheet: when it was done (null: not yet). */
export type PracticeRow = { done_at: string | null };

/**
 * "מעקב תרגולים שנעשו": the practice a student has done, newest first. A sheet is a record of work that
 * was done (its `done_at` is when), not a task to close.
 */
export function practiceLog<S extends PracticeRow>(sheets: S[]): (S & { done_at: string })[] {
  return sheets
    .filter((s): s is S & { done_at: string } => s.done_at !== null)
    .sort((a, b) => Date.parse(b.done_at) - Date.parse(a.done_at));
}

/** The last practice done, or null when nothing was recorded yet. */
export function lastPractice<S extends PracticeRow>(sheets: S[]): (S & { done_at: string }) | null {
  return practiceLog(sheets)[0] ?? null;
}
