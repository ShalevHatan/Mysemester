/** What changed about an item since the student last saw it. */
export type ItemFlags = {
  /** Appeared in a sync after the source was connected, and not seen yet. */
  isNew: boolean;
  /** The sync moved the due date since the student last saw the item: the old date. */
  movedFrom: string | null;
};

type Flaggable = {
  source: string;
  pre_connection: boolean;
  first_seen_at?: string | null;
  seen_at?: string | null;
  previous_due_at?: string | null;
  due_changed_at?: string | null;
};

/** Items synced right after connecting are the starting list, not news. */
const FIRST_SYNC_GRACE_MS = 10 * 60 * 1000;

/**
 * "חדש": a Moodle item first seen more than 10 minutes after Moodle was connected, never seen by
 * the student. "המועד השתנה": the sync moved its date after the student last saw it (or ever, if
 * never seen). Seeing the item clears both.
 */
export function itemFlags(item: Flaggable, connectedAt: string | null): ItemFlags {
  const seen = item.seen_at ? Date.parse(item.seen_at) : null;
  const firstSeen = item.first_seen_at ? Date.parse(item.first_seen_at) : null;
  const connected = connectedAt ? Date.parse(connectedAt) : null;
  const isNew =
    item.source === 'moodle' &&
    !item.pre_connection &&
    seen === null &&
    firstSeen !== null &&
    connected !== null &&
    firstSeen - connected > FIRST_SYNC_GRACE_MS;
  const changed = item.due_changed_at ? Date.parse(item.due_changed_at) : null;
  const moved = item.previous_due_at && changed !== null && (seen === null || changed > seen) ? item.previous_due_at : null;
  return { isNew, movedFrom: moved };
}

/** Whether the page should mark the item seen after showing it. */
export const needsSeen = (f: ItemFlags) => f.isNew || f.movedFrom !== null;
