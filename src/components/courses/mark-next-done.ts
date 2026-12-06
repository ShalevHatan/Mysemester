import { statusBeforeDone, type TaskStatus } from '@/domain/item-status';

/** What "סמן את הבאה כהושלמה" needs from its screen. */
export type MarkDoneDeps = {
  save: (id: string, status: TaskStatus) => Promise<{ ok: boolean }>;
  /** Reloads the course's record from the server. */
  refresh: () => void;
  /** Tells the student the save failed. */
  failed: () => void;
  /** Tells the student it was marked done, with "בטל". */
  done: (undo: () => void) => void;
};

/** Marks an item done, and offers to put it back where it was. */
export async function markDoneWithUndo(item: { id: string; status: string }, deps: MarkDoneDeps): Promise<void> {
  const previous = statusBeforeDone(item.status);
  // A save that never reached the server (no network) failed like one the server refused.
  const r = await deps.save(item.id, 'done').catch(() => ({ ok: false }));
  if (!r.ok) {
    deps.failed();
    return;
  }
  deps.refresh();
  deps.done(() => {
    // "בטל" is a save like any other: one that did not go through is said, not dropped.
    void deps.save(item.id, previous).then(
      (undone) => (undone.ok ? deps.refresh() : deps.failed()),
      () => deps.failed(),
    );
  });
}
