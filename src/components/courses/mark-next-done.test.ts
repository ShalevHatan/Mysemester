import { describe, expect, it, vi } from 'vitest';
import { markDoneWithUndo } from './mark-next-done';

type Status = 'not_started' | 'in_progress' | 'done';

/** What the button's screen does, recorded in order. */
function screen(saves: ({ ok: boolean } | Error)[] = [{ ok: true }]) {
  const seen: string[] = [];
  let undo: (() => void) | null = null;
  const save = vi.fn(async (_id: string, status: Status) => {
    seen.push(`save:${status}`);
    const next = saves.length > 1 ? saves.shift()! : saves[0];
    if (next instanceof Error) throw next;
    return next;
  });
  return {
    seen,
    save,
    deps: {
      save,
      refresh: () => void seen.push('refresh'),
      failed: () => void seen.push('failed'),
      done: (onUndo: () => void) => {
        seen.push('done');
        undo = onUndo;
      },
    },
    /** Presses "בטל" and waits for it to finish. */
    async pressUndo(until: 'refresh' | 'failed' = 'refresh') {
      undo!();
      await vi.waitFor(() => expect(seen.at(-1)).toBe(until));
    },
  };
}

describe('markDoneWithUndo: "סמן את הבאה כהושלמה"', () => {
  it('saves the item as done, refreshes the page, then offers "בטל"', async () => {
    const s = screen();
    await markDoneWithUndo({ id: 'i1', status: 'not_started' }, s.deps);
    expect(s.save).toHaveBeenCalledWith('i1', 'done');
    expect(s.seen).toEqual(['save:done', 'refresh', 'done']);
  });

  it('says so when the save failed, and offers no "בטל"', async () => {
    const s = screen([{ ok: false }]);
    await markDoneWithUndo({ id: 'i1', status: 'not_started' }, s.deps);
    expect(s.seen).toEqual(['save:done', 'failed']);
  });

  it('says so when the save never reached the server, and offers no "בטל"', async () => {
    const s = screen([new Error('network')]);
    await markDoneWithUndo({ id: 'i1', status: 'not_started' }, s.deps);
    expect(s.seen).toEqual(['save:done', 'failed']);
  });

  it.each([
    ['in_progress', 'in_progress'],
    ['not_started', 'not_started'],
  ] as const)('"בטל" puts an item that was %s back to %s and refreshes', async (status, back) => {
    const s = screen();
    await markDoneWithUndo({ id: 'i1', status }, s.deps);
    await s.pressUndo();
    expect(s.save).toHaveBeenLastCalledWith('i1', back);
    expect(s.seen).toEqual(['save:done', 'refresh', 'done', `save:${back}`, 'refresh']);
  });

  it.each([
    ['was refused', { ok: false }],
    ['never reached the server', new Error('network')],
  ])('says so when the save of "בטל" %s', async (_why, answer) => {
    const s = screen([{ ok: true }, answer]);
    await markDoneWithUndo({ id: 'i1', status: 'in_progress' }, s.deps);
    await s.pressUndo('failed');
    expect(s.seen).toEqual(['save:done', 'refresh', 'done', 'save:in_progress', 'failed']);
  });
});
