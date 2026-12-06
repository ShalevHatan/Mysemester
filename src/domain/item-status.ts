import type { HomeItem } from './assignment-status';
import { itemFlags, needsSeen } from './item-flags';

/** The statuses a student gives an item. */
export type TaskStatus = 'not_started' | 'in_progress' | 'done';

/** The list with one item's status changed (the list itself is left as it was). */
export function withStatus(items: HomeItem[], change: { id: string; status: TaskStatus }): HomeItem[] {
  return items.map((i) => (i.id === change.id ? { ...i, status: change.status } : i));
}

/** Where "בטל" puts back an item that was marked done: "בעבודה" stays, anything else is "לא התחלתי". */
export function statusBeforeDone(status: string): TaskStatus {
  return status === 'in_progress' ? 'in_progress' : 'not_started';
}

/** The items shown with "חדש" or "המועד השתנה": they are marked seen once they had a moment on screen. */
export function unseenIds(items: HomeItem[], connectedAt: string | null): string[] {
  return items.filter((i) => needsSeen(itemFlags(i, connectedAt))).map((i) => i.id);
}
