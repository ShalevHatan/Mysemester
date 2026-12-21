import type { TaskStatus } from '@/domain/item-status';

export type { TaskStatus };
/** Saves one status on the server; resolves to whether it saved. */
export type SaveStatus = (id: string, status: TaskStatus) => Promise<{ ok: boolean }>;

type Entry = { latest: TaskStatus; sent?: TaskStatus; running: Promise<boolean> };

/**
 * One queue per item: the first change is sent at once; changes made while it is in flight
 * collapse into one follow-up with the last value (last click wins). Every caller of an item
 * gets the same promise, which resolves to whether the final send saved.
 */
export function createStatusQueue(save: SaveStatus) {
  const entries = new Map<string, Entry>();

  async function drain(id: string, entry: Entry): Promise<boolean> {
    let ok = true;
    while (entry.sent !== entry.latest) {
      const status = entry.latest;
      try {
        ok = (await save(id, status)).ok;
      } catch {
        ok = false;
      }
      entry.sent = status;
    }
    entries.delete(id);
    return ok;
  }

  return {
    set(id: string, status: TaskStatus): Promise<boolean> {
      const current = entries.get(id);
      if (current) {
        current.latest = status;
        return current.running;
      }
      const entry = { latest: status } as Entry;
      entries.set(id, entry);
      entry.running = drain(id, entry);
      return entry.running;
    },
  };
}
