import { describe, expect, it, vi } from 'vitest';
import { createStatusQueue } from './status-queue';

type Status = 'not_started' | 'in_progress' | 'done';

/** A save that waits for `release()` so the test controls when a request "returns". */
function deferredSave() {
  const calls: { id: string; status: Status; resolve: (r: { error: boolean }) => void }[] = [];
  const save = vi.fn(
    (id: string, status: Status) =>
      new Promise<{ error: boolean }>((resolve) => {
        calls.push({ id, status, resolve });
      }),
  );
  return { save, calls };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('createStatusQueue', () => {
  it('sends a single change at once and reports success', async () => {
    const { save, calls } = deferredSave();
    const queue = createStatusQueue(save);
    const done = queue.set('a', 'done');
    expect(save).toHaveBeenCalledWith('a', 'done');
    calls[0].resolve({ error: false });
    expect(await done).toBe(true);
  });

  it('while a request is in flight, sends only the last value afterwards (last click wins)', async () => {
    const { save, calls } = deferredSave();
    const queue = createStatusQueue(save);
    const first = queue.set('a', 'done');
    const second = queue.set('a', 'not_started');
    const third = queue.set('a', 'in_progress');
    expect(save).toHaveBeenCalledTimes(1);
    calls[0].resolve({ error: false });
    await tick();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith('a', 'in_progress');
    calls[1].resolve({ error: false });
    expect(await Promise.all([first, second, third])).toEqual([true, true, true]);
  });

  it('skips the follow-up when the last value equals the one already sent', async () => {
    const { save, calls } = deferredSave();
    const queue = createStatusQueue(save);
    const p = queue.set('a', 'done');
    queue.set('a', 'not_started');
    queue.set('a', 'done');
    calls[0].resolve({ error: false });
    await p;
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('keeps items independent', async () => {
    const { save, calls } = deferredSave();
    const queue = createStatusQueue(save);
    queue.set('a', 'done');
    queue.set('b', 'in_progress');
    expect(save).toHaveBeenCalledTimes(2);
    calls.forEach((c) => c.resolve({ error: false }));
  });

  it('reports failure when the last send fails', async () => {
    const { save, calls } = deferredSave();
    const queue = createStatusQueue(save);
    const p = queue.set('a', 'done');
    calls[0].resolve({ error: true });
    expect(await p).toBe(false);
  });

  it('treats a thrown save as a failure', async () => {
    const queue = createStatusQueue(async () => {
      throw new Error('network');
    });
    expect(await queue.set('a', 'done')).toBe(false);
  });

  it('reports success when an earlier send failed but the final one saved', async () => {
    const { save, calls } = deferredSave();
    const queue = createStatusQueue(save);
    const p = queue.set('a', 'done');
    queue.set('a', 'in_progress');
    calls[0].resolve({ error: true });
    await tick();
    calls[1].resolve({ error: false });
    expect(await p).toBe(true);
  });

  it('starts fresh after draining', async () => {
    const { save, calls } = deferredSave();
    const queue = createStatusQueue(save);
    const p = queue.set('a', 'done');
    calls[0].resolve({ error: false });
    await p;
    const q = queue.set('a', 'done');
    expect(save).toHaveBeenCalledTimes(2);
    calls[1].resolve({ error: false });
    expect(await q).toBe(true);
  });
});
