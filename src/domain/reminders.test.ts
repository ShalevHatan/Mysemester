import { describe, expect, it } from 'vitest';
import type { HomeItem } from './assignment-status';
import { activeReminders, type ReminderInput } from './reminders';

const NOW = Date.parse('2026-12-02T10:00:00Z'); // Wednesday 12:00 in Jerusalem
/** An item with defaults; each test overrides what it is about. */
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
const base: ReminderInput = { courses: [{ id: 'c1', name: 'פיזיקה' }], items: [item({})], states: [], settings: [] };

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

  it('a passed personal target makes a target_passed reminder', () => {
    const r = activeReminders(
      {
        ...base,
        items: [item({ due_at: '2026-12-20T21:59:00Z', target_date: '2026-12-01' })],
      },
      NOW,
    );
    expect(r.map((x) => [x.reason, x.itemId, x.key])).toEqual([['target_passed', 'i1', 'target_passed:i1:2026-12-01']]);
    expect(r[0].text).toBe('היעד האישי לתרגיל 3 עבר');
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

describe('activeReminders: due_tomorrow, from 07:30 (Jerusalem) on the day before the due day', () => {
  // NOW is Wednesday 2026-12-02 12:00 in Jerusalem; due Thursday 23:59.
  const thursday = '2026-12-03T21:59:00Z';
  const tomorrow = (over: Partial<HomeItem & { target_date: string | null }> = {}) => ({ ...base, items: [item({ due_at: thursday, ...over })] });

  it('an open item due tomorrow makes one due_tomorrow reminder, keyed by its due day', () => {
    const r = activeReminders(tomorrow(), NOW);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ reason: 'due_tomorrow', key: 'due_tomorrow:i1:2026-12-03', deliveryKey: 'due_tomorrow:i1:2026-12-03:0', date: '2026-12-03' });
    expect(r[0].text).toBe('ההגשה של תרגיל 3 מחר');
  });

  it('starts at 07:30 on the day before, not a minute earlier', () => {
    expect(activeReminders(tomorrow(), Date.parse('2026-12-02T05:29:00Z'))).toEqual([]);
    expect(activeReminders(tomorrow(), Date.parse('2026-12-02T05:30:00Z'))).toHaveLength(1);
  });

  it('keeps the 07:30 wall-clock time across the switch to summer time', () => {
    // Summer time starts Friday 2027-03-26 at 02:00, so 07:30 that morning is 04:30Z.
    const sat = { ...base, items: [item({ due_at: '2027-03-27T20:59:00Z' })] };
    expect(activeReminders(sat, Date.parse('2027-03-26T04:29:00Z'))).toEqual([]);
    expect(activeReminders(sat, Date.parse('2027-03-26T04:30:00Z'))).toHaveLength(1);
  });

  it('the text and the line under it name the same day: due today at 23:59, and due tomorrow', () => {
    const today = activeReminders(tomorrow({ due_at: '2026-12-02T21:59:00Z' }), NOW)[0];
    expect([today.text, today.detail]).toEqual(['ההגשה של תרגיל 3 היום', 'מטלה שמועד ההגשה שלה היום']);
    // One minute before the deadline, and just after midnight in Jerusalem (still 1.12 in UTC).
    expect(activeReminders(tomorrow({ due_at: '2026-12-02T21:59:00Z' }), Date.parse('2026-12-02T21:58:00Z'))[0].detail).toContain('היום');
    expect(activeReminders(tomorrow({ due_at: '2026-12-02T21:59:00Z' }), Date.parse('2026-12-01T22:05:00Z'))[0].detail).toContain('היום');
    const next = activeReminders(tomorrow(), NOW)[0];
    expect([next.text, next.detail]).toEqual(['ההגשה של תרגיל 3 מחר', 'מטלה שמועד ההגשה שלה מחר']);
  });

  it('a dismissed ("ראיתי") reminder stays away', () => {
    const states = [{ reminder_key: 'due_tomorrow:i1:2026-12-03', snoozed_until: '9999-12-31T00:00:00.000Z', snooze_count: 0 }];
    expect(activeReminders({ ...tomorrow(), states }, NOW)).toEqual([]);
  });

  it('not two days ahead', () => {
    expect(activeReminders(tomorrow({ due_at: '2026-12-04T21:59:00Z' }), NOW)).toEqual([]);
  });

  it('an item added after 07:30 on the day before, or due later today, still gets it while open', () => {
    const r = activeReminders(tomorrow({ due_at: '2026-12-02T20:00:00Z' }), NOW);
    expect(r.map((x) => [x.reason, x.key, x.text])).toEqual([['due_tomorrow', 'due_tomorrow:i1:2026-12-02', 'ההגשה של תרגיל 3 היום']]);
  });

  it('every kind with a deadline, from Moodle or added by hand', () => {
    for (const over of [{ kind: 'assignment' }, { kind: 'quiz_close' }, { kind: 'task', source: 'manual' }, { kind: 'assignment', source: 'manual' }]) {
      const r = activeReminders(tomorrow(over), NOW);
      expect(r.map((x) => x.reason)).toEqual(['due_tomorrow']);
      expect(r[0].imported).toBe(over.source !== 'manual');
    }
  });

  it('none for a submitted, not-relevant, removed, pre-connection item or a quiz opening', () => {
    for (const over of [{ status: 'done' }, { status: 'not_relevant' }, { removed_at: '2026-12-01T00:00:00Z' }, { pre_connection: true }, { kind: 'quiz_open' }]) {
      expect(activeReminders(tomorrow(over), NOW)).toEqual([]);
    }
  });

  it('once the deadline passes it gives way to overdue_open', () => {
    expect(activeReminders(tomorrow(), Date.parse('2026-12-03T22:00:00Z')).map((x) => x.reason)).toEqual(['overdue_open']);
  });

  it('a passed personal target and a deadline tomorrow are two reminders', () => {
    const r = activeReminders(tomorrow({ target_date: '2026-12-01' }), NOW);
    expect(r.map((x) => x.reason).sort()).toEqual(['due_tomorrow', 'target_passed']);
  });

  it('can be turned off and snoozed like the other types', () => {
    expect(activeReminders({ ...tomorrow(), settings: [{ reminder_type: 'due_tomorrow', enabled: false }] }, NOW)).toEqual([]);
    const states = [{ reminder_key: 'due_tomorrow:i1:2026-12-03', snoozed_until: '2026-12-03T06:00:00Z', snooze_count: 1 }];
    expect(activeReminders({ ...tomorrow(), states }, NOW)).toEqual([]);
    expect(activeReminders({ ...tomorrow(), states }, Date.parse('2026-12-03T06:00:01Z'))[0].deliveryKey).toBe('due_tomorrow:i1:2026-12-03:1');
  });
});
