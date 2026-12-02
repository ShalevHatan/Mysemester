import { describe, expect, it } from 'vitest';
import { itemFlags, needsSeen } from './item-flags';

const connected = '2026-11-01T10:00:00Z';
const base = { source: 'moodle', pre_connection: false, first_seen_at: '2026-11-20T10:00:00Z', seen_at: null, previous_due_at: null, due_changed_at: null };

describe('itemFlags', () => {
  it('a Moodle item that appeared after connecting and was never seen is new', () => {
    expect(itemFlags(base, connected)).toEqual({ isNew: true, movedFrom: null });
  });

  it('items from the first sync, pre-connection items, manual items and seen items are not new', () => {
    expect(itemFlags({ ...base, first_seen_at: '2026-11-01T10:05:00Z' }, connected).isNew).toBe(false);
    expect(itemFlags({ ...base, pre_connection: true }, connected).isNew).toBe(false);
    expect(itemFlags({ ...base, source: 'manual' }, connected).isNew).toBe(false);
    expect(itemFlags({ ...base, seen_at: '2026-11-21T10:00:00Z' }, connected).isNew).toBe(false);
    expect(itemFlags(base, null).isNew).toBe(false);
  });

  it('a date moved after the student last saw the item shows the old date, until seen again', () => {
    const moved = { ...base, seen_at: '2026-11-21T10:00:00Z', previous_due_at: '2026-12-01T21:59:00Z', due_changed_at: '2026-11-25T08:00:00Z' };
    expect(itemFlags(moved, connected)).toEqual({ isNew: false, movedFrom: '2026-12-01T21:59:00Z' });
    expect(itemFlags({ ...moved, seen_at: '2026-11-26T08:00:00Z' }, connected).movedFrom).toBeNull();
    expect(needsSeen(itemFlags(moved, connected))).toBe(true);
    expect(needsSeen(itemFlags({ ...moved, seen_at: '2026-11-26T08:00:00Z' }, connected))).toBe(false);
  });
});
