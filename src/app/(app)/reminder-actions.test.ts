import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '../../../tests/fake-supabase';

const USER = '00000000-0000-0000-0000-00000000000a';
const db = fakeSupabase();
const revalidatePath = vi.fn();
const logEvent = vi.fn();

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/server/auth/require-user', () => ({ requireUser: vi.fn(async () => ({ sub: USER })) }));
vi.mock('@/server/log', () => ({ logEvent }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => db.client }));

const { snoozeReminder, dismissReminder, setReminderType } = await import('./reminder-actions');

const KEY = 'due_tomorrow:00000000-0000-4000-8000-000000000001:2026-12-07';
const STATE = '00000000-0000-4000-8000-000000000009';

beforeEach(() => {
  db.reset();
  revalidatePath.mockClear();
  logEvent.mockClear();
  // Sunday 6.12.2026, 14:00 in Jerusalem.
  vi.useFakeTimers({ now: new Date('2026-12-06T12:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('snoozeReminder', () => {
  it('hides a reminder for the first time until 08:00 tomorrow in Jerusalem', async () => {
    db.answer({ data: null, error: null }, { error: null });
    expect(await snoozeReminder(KEY)).toEqual({ ok: true });
    expect(db.args('insert')).toEqual([[{ reminder_key: KEY, snoozed_until: '2026-12-07T06:00:00.000Z', snooze_count: 1 }]]);
    expect(revalidatePath.mock.calls).toEqual([['/', 'layout']]);
  });

  it('counts another push of the same reminder', async () => {
    db.answer({ data: { id: STATE, snooze_count: 2 }, error: null }, { error: null });
    expect(await snoozeReminder(KEY)).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ snoozed_until: '2026-12-07T06:00:00.000Z', snooze_count: 3 }]]);
    expect(db.args('eq')).toContainEqual(['id', STATE]);
    expect(db.args('insert')).toEqual([]);
  });

  it.each(['', 'due_tomorrow', 'other:00000000-0000-4000-8000-000000000001:2026-12-07', 42])('refuses the key %o without touching the database', async (key) => {
    expect(await snoozeReminder(key as never)).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('reports a failed read or a failed write, and refreshes nothing', async () => {
    db.answer({ data: null, error: { code: '42501' } }, { error: null });
    expect(await snoozeReminder(KEY)).toEqual({ ok: false });
    db.answer({ data: null, error: null }, { error: { code: '42501' } });
    expect(await snoozeReminder(KEY)).toEqual({ ok: false });
    expect(logEvent.mock.calls).toEqual([
      ['reminder.snooze', { userId: USER, status: 'error', code: 'db' }],
      ['reminder.snooze', { userId: USER, status: 'error', code: 'db' }],
    ]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('dismissReminder ("ראיתי")', () => {
  it('hides the reminder for good, first time or after a snooze, without counting a new push', async () => {
    db.answer({ data: null, error: null }, { error: null });
    expect(await dismissReminder(KEY)).toEqual({ ok: true });
    expect(db.args('insert')).toEqual([[{ reminder_key: KEY, snoozed_until: '9999-12-31T00:00:00.000Z', snooze_count: 0 }]]);
    db.reset();
    db.answer({ data: { id: STATE }, error: null }, { error: null });
    expect(await dismissReminder(KEY)).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ snoozed_until: '9999-12-31T00:00:00.000Z' }]]);
  });

  it('refuses a bad key and reports a database error', async () => {
    expect(await dismissReminder('nope')).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
    db.answer({ data: null, error: null }, { error: { code: '42501' } });
    expect(await dismissReminder(KEY)).toEqual({ ok: false });
  });
});

describe('setReminderType', () => {
  it('saves a setting for the first time', async () => {
    db.answer({ data: null, error: null }, { error: null });
    expect(await setReminderType('due_tomorrow', false)).toEqual({ ok: true });
    expect(db.args('insert')).toEqual([[{ reminder_type: 'due_tomorrow', enabled: false }]]);
    expect(revalidatePath.mock.calls).toEqual([['/', 'layout']]);
  });

  it('changes a setting that exists', async () => {
    db.answer({ data: { id: STATE }, error: null }, { error: null });
    expect(await setReminderType('due_tomorrow', true)).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ enabled: true }]]);
    expect(db.args('insert')).toEqual([]);
  });

  it('refuses an unknown type, or a value that is not on or off', async () => {
    expect(await setReminderType('nope', true)).toEqual({ ok: false });
    expect(await setReminderType('due_tomorrow', 'yes' as never)).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
  });

  it('reports a database error', async () => {
    db.answer({ data: null, error: null }, { error: { code: '42501' } });
    expect(await setReminderType('due_tomorrow', true)).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('reminder.settings', { userId: USER, status: 'error', code: 'db' });
  });
});
