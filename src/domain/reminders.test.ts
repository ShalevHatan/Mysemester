import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { activeReminders, type ReminderInput } from './reminders';

const NOW = Date.parse('2026-12-02T10:00:00Z'); // Wednesday 12:00 in Jerusalem
const item = (over: Partial<HomeItem & { target_date: string | null }>): HomeItem & { course_id: string; target_date: string | null } => ({
  id: 'i1',
  course_id: 'c1',
  title: 'תרגיל 3',
  kind: 'assignment',
  due_at: '2026-12-01T21:59:00Z',
  status: 'not_started',
  pre_connection: false,
  missing_since: null,
  source: 'moodle',
  is_manual_date: false,
  removed_at: null,
  target_date: null,
  ...over,
});
const base: ReminderInput = { courses: [{ id: 'c1', name: 'פיזיקה' }], items: [item({})], sheets: [], states: [], settings: [] };

describe('activeReminders (acceptance scenario 9)', () => {
  it('an open item past its due date makes one reminder, keyed by reason, item and date', () => {
    const r = activeReminders(base, NOW);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ reason: 'overdue_open', key: 'overdue_open:i1:2026-12-01', deliveryKey: 'overdue_open:i1:2026-12-01:0', courseName: 'פיזיקה' });
    expect(r[0].text).toBe('המועד של תרגיל 3 עבר, והיא עדיין פתוחה');
    // The same input gives the same reminder: a refresh never duplicates it.
    expect(activeReminders(base, NOW)).toEqual(r);
  });

  it('moving the date to the future or marking it done removes the reason', () => {
    expect(activeReminders({ ...base, items: [item({ due_at: '2026-12-09T21:59:00Z' })] }, NOW)).toEqual([]);
    expect(activeReminders({ ...base, items: [item({ status: 'done' })] }, NOW)).toEqual([]);
  });

  it('a new due date makes a new instance (a new key)', () => {
    const r = activeReminders({ ...base, items: [item({ due_at: '2026-11-30T21:59:00Z' })] }, NOW);
    expect(r[0].key).toBe('overdue_open:i1:2026-11-30');
  });

  it('never for quiz openings, pre-connection or removed items', () => {
    for (const over of [{ kind: 'quiz_open' }, { pre_connection: true }, { removed_at: '2026-12-01T00:00:00Z' }]) {
      expect(activeReminders({ ...base, items: [item(over)] }, NOW)).toEqual([]);
    }
  });

  it('a passed personal target (item or sheet) makes a target_passed reminder', () => {
    const r = activeReminders(
      {
        ...base,
        items: [item({ due_at: '2026-12-20T21:59:00Z', target_date: '2026-12-01' })],
        sheets: [{ id: 's1', course_id: 'c1', label: 'דף 2', done_at: null, target_date: '2026-11-30' }, { id: 's2', course_id: 'c1', label: 'דף 3', done_at: null, target_date: '2026-12-02' }],
      },
      NOW,
    );
    expect(r.map((x) => [x.reason, x.itemId, x.key])).toEqual([
      ['target_passed', 's1', 'target_passed:s1:2026-11-30'],
      ['target_passed', 'i1', 'target_passed:i1:2026-12-01'],
    ]);
    expect(r[0].text).toBe('היעד האישי לדף 2 עבר');
  });

  it('a snoozed reminder waits until tomorrow, then returns with a new delivery key', () => {
    const states = [{ reminder_key: 'overdue_open:i1:2026-12-01', snoozed_until: '2026-12-03T06:00:00Z', snooze_count: 1 }];
    expect(activeReminders({ ...base, states }, NOW)).toEqual([]);
    const later = activeReminders({ ...base, states }, Date.parse('2026-12-03T07:00:00Z'));
    expect(later[0].deliveryKey).toBe('overdue_open:i1:2026-12-01:1');
  });

  it('a type turned off makes no reminders', () => {
    expect(activeReminders({ ...base, settings: [{ reminder_type: 'overdue_open', enabled: false }] }, NOW)).toEqual([]);
  });
});
