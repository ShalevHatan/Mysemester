'use client';

import { useCallback, useEffect, useOptimistic, useRef, useTransition } from 'react';
import { markSeen, setAssignmentStatus } from '@/app/(app)/actions';
import { toast } from '@/components/ui/Toaster';
import type { HomeItem } from '@/domain/assignment-status';
import { unseenIds, withStatus, type TaskStatus } from '@/domain/item-status';
import { createStatusQueue } from './status-queue';

const SAVE_FAILED = 'לא הצלחנו לשמור. נסה שוב.';
/** Items shown with "חדש" or "המועד השתנה" are marked seen once they had this long on screen. */
const SEEN_AFTER_MS = 1500;

/**
 * The student's status of the items on a screen. A change shows at once and is saved after; each
 * item's saves go through one queue, so the last click wins, and a failed save puts the item
 * back and says so (one message at a time, under `failedToastId`). Items shown as new or moved
 * are marked seen.
 */
export function useItemStatus(items: HomeItem[], connectedAt: string | null, failedToastId: string) {
  const [shown, addChange] = useOptimistic(items, withStatus);
  const [saving, startTransition] = useTransition();
  const queue = useRef<ReturnType<typeof createStatusQueue>>(null);

  /** Saves without touching what is shown: for a screen that is going away. */
  const saveNow = useCallback(
    (id: string, status: TaskStatus) => (queue.current ??= createStatusQueue(setAssignmentStatus)).set(id, status),
    [],
  );

  useEffect(() => {
    const ids = unseenIds(items, connectedAt);
    if (ids.length === 0) return;
    const timer = setTimeout(() => void markSeen(ids), SEEN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [items, connectedAt]);

  const change = (id: string, status: TaskStatus) => {
    startTransition(async () => {
      addChange({ id, status });
      const ok = await saveNow(id, status);
      if (!ok) toast.error(SAVE_FAILED, { id: failedToastId });
    });
  };

  return {
    /** The items, with the changes that are not saved yet. */
    items: shown,
    /** True while any save runs. */
    saving,
    change,
    saveNow,
  };
}
