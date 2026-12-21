import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { statusBeforeDone, unseenIds, withStatus } from './item-status';

/** An item with defaults; each test overrides what it is about. */
const item = (over: Partial<HomeItem> & { id: string }): HomeItem => ({
  course_id: 'c1',
  title: 'מטלה',
  kind: 'assignment',
  due_at: '2026-12-10T21:59:00Z',
  status: 'not_started',
  pre_connection: false,
  missing_since: null,
  source: 'moodle',
  is_manual_date: false,
  ...over,
});

describe('withStatus', () => {
  it('changes the status of the one item and leaves the list itself as it was', () => {
    const items = [item({ id: 'a' }), item({ id: 'b', status: 'in_progress' })];
    const next = withStatus(items, { id: 'a', status: 'done' });
    expect(next.map((i) => i.status)).toEqual(['done', 'in_progress']);
    expect(items.map((i) => i.status)).toEqual(['not_started', 'in_progress']);
    expect(next[1]).toBe(items[1]);
  });

  it('changes nothing for an item that is not in the list', () => {
    const items = [item({ id: 'a' })];
    expect(withStatus(items, { id: 'x', status: 'done' })).toEqual(items);
  });
});

describe('statusBeforeDone: where "בטל" puts an item back', () => {
  it('keeps "בעבודה"', () => {
    expect(statusBeforeDone('in_progress')).toBe('in_progress');
  });

  it.each(['not_started', 'done', 'not_relevant', ''])('is "לא התחלתי" for %o', (status) => {
    expect(statusBeforeDone(status)).toBe('not_started');
  });
});

describe('unseenIds: the items to mark seen once they were shown', () => {
  const CONNECTED = '2026-11-01T08:00:00Z';

  it('lists a new item and an item whose date moved, and no others', () => {
    const items = [
      item({ id: 'plain', first_seen_at: '2026-11-01T08:01:00Z' }),
      item({ id: 'new', first_seen_at: '2026-11-20T08:00:00Z' }),
      item({ id: 'moved', first_seen_at: '2026-11-01T08:01:00Z', previous_due_at: '2026-12-01T21:59:00Z', due_changed_at: '2026-11-25T08:00:00Z' }),
      item({ id: 'seen', first_seen_at: '2026-11-20T08:00:00Z', seen_at: '2026-11-21T08:00:00Z' }),
    ];
    expect(unseenIds(items, CONNECTED)).toEqual(['new', 'moved']);
  });

  it('lists nothing as new when Moodle is not connected', () => {
    expect(unseenIds([item({ id: 'new', first_seen_at: '2026-11-20T08:00:00Z' })], null)).toEqual([]);
  });
});
