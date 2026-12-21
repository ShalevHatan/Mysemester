import { describe, expect, it } from 'vitest';
import { lastPractice, practiceLog } from './practice-log';

/** A practice sheet, done or not. */
const sheet = (id: string, done_at: string | null) => ({ id, done_at });

describe('practiceLog', () => {
  it('lists practice that was done, newest first', () => {
    const log = practiceLog([sheet('a', '2026-11-20T10:00:00Z'), sheet('c', '2026-12-01T10:00:00Z'), sheet('b', '2026-11-25T10:00:00Z')]);
    expect(log.map((s) => s.id)).toEqual(['c', 'b', 'a']);
  });

  it('leaves out a row that was never done', () => {
    expect(practiceLog([sheet('open', null), sheet('a', '2026-11-20T10:00:00Z')]).map((s) => s.id)).toEqual(['a']);
  });
});

describe('lastPractice', () => {
  it('is the newest one, or null when nothing was recorded', () => {
    expect(lastPractice([sheet('a', '2026-11-20T10:00:00Z'), sheet('b', '2026-11-25T10:00:00Z')])?.id).toBe('b');
    expect(lastPractice([])).toBeNull();
    expect(lastPractice([sheet('open', null)])).toBeNull();
  });
});
