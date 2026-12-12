import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@/lib/supabase/database.types';
import { deliverReminders, type SendPush } from './deliver';

const reminders = vi.hoisted(() => ({ active: [] as { deliveryKey: string; key: string; courseId: string }[] }));
type Load = (db: unknown, userId: string) => Promise<unknown>;
const load = vi.hoisted(() => ({ fn: (async () => ({})) as Load }));
vi.mock('@/server/reminders/load', () => ({ loadReminderInput: (db: unknown, userId: string) => load.fn(db, userId) }));
vi.mock('@/domain/reminders', () => ({ activeReminders: () => reminders.active }));


// The database CHECK already refuses such a row; this is the last line before the server sends.
describe('deliverReminders', () => {
  it('never sends to an endpoint outside the push services, and never loads that user', async () => {
    const row = { id: 's1', user_id: 'u1', endpoint: 'https://169.254.169.254/latest', p256dh: 'k', auth: 'a' };
    const from = vi.fn((table: string) => {
      if (table !== 'push_subscriptions') throw new Error(`unexpected table ${table}`);
      return { select: () => ({ is: async () => ({ data: [row], error: null }) }) };
    });
    const send = vi.fn();
    const tally = await deliverReminders({ from } as unknown as SupabaseClient<Database>, Date.now(), send);
    expect(send).not.toHaveBeenCalled();
    expect(from).toHaveBeenCalledTimes(1);
    expect(tally).toEqual({ users: 0, sent: 0, gone: 0, failed: 0, skipped: 1, deferred: 0 });
  });

  it('an expired device does not make the next device miss the reminder', async () => {
    reminders.active = [{ deliveryKey: 'k1', key: 'r1', courseId: 'c1' }];
    const device = (id: string) => ({ id, user_id: 'u1', endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, p256dh: 'k', auth: 'a' });
    const done = { then: (resolve: (v: unknown) => void) => resolve({ error: null }) };
    const from = vi.fn((table: string) => {
      if (table === 'push_subscriptions') {
        return { select: () => ({ is: async () => ({ data: [device('gone'), device('next'), device('last')], error: null }) }), update: () => ({ eq: () => done }) };
      }
      // push_deliveries: every claim succeeds; a claim given back is deleted.
      return { insert: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'd1' }, error: null }) }) }), delete: () => ({ eq: () => done }) };
    });
    const send = vi.fn(async (sub: { id: string }) => (sub.id === 'gone' ? ('gone' as const) : ('ok' as const)));
    const tally = await deliverReminders({ from } as unknown as SupabaseClient<Database>, Date.now(), send);
    expect(send.mock.calls.map(([sub]) => sub.id)).toEqual(['gone', 'next', 'last']);
    expect(tally).toMatchObject({ sent: 2, gone: 1 });
  });

  it('an expired device is not tried again for the next reminder of the same run', async () => {
    reminders.active = [
      { deliveryKey: 'k1', key: 'r1', courseId: 'c1' },
      { deliveryKey: 'k2', key: 'r2', courseId: 'c1' },
    ];
    const device = (id: string) => ({ id, user_id: 'u1', endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, p256dh: 'k', auth: 'a' });
    const done = { then: (resolve: (v: unknown) => void) => resolve({ error: null }) };
    const from = vi.fn((table: string) => {
      if (table === 'push_subscriptions') {
        return { select: () => ({ is: async () => ({ data: [device('gone'), device('ok')], error: null }) }), update: () => ({ eq: () => done }) };
      }
      return { insert: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'd1' }, error: null }) }) }), delete: () => ({ eq: () => done }) };
    });
    const send = vi.fn(async (sub: { id: string }) => (sub.id === 'gone' ? ('gone' as const) : ('ok' as const)));
    await deliverReminders({ from } as unknown as SupabaseClient<Database>, Date.now(), send);
    expect(send.mock.calls.map(([sub]) => sub.id)).toEqual(['gone', 'ok', 'ok']);
  });

  // Three users, one device each; every claim succeeds and every send is ok.
  function threeUsers() {
    reminders.active = [{ deliveryKey: 'k1', key: 'r1', courseId: 'c1' }];
    const device = (user: string) => ({ id: `d-${user}`, user_id: user, endpoint: `https://fcm.googleapis.com/fcm/send/${user}`, p256dh: 'k', auth: 'a' });
    const done = { then: (resolve: (v: unknown) => void) => resolve({ error: null }) };
    const from = vi.fn((table: string) => {
      if (table === 'push_subscriptions') {
        return { select: () => ({ is: async () => ({ data: [device('u1'), device('u2'), device('u3')], error: null }) }), update: () => ({ eq: () => done }) };
      }
      return { insert: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: 'd1' }, error: null }) }) }), delete: () => ({ eq: () => done }) };
    });
    const send = vi.fn<SendPush>(async () => 'ok');
    return { db: { from } as unknown as SupabaseClient<Database>, send };
  }

  it("one user's data that throws does not stop the users after them", async () => {
    const { db, send } = threeUsers();
    load.fn = async (_db, userId) => {
      if (userId === 'u1') throw new RangeError('Invalid time value');
      return {};
    };
    const tally = await deliverReminders(db, Date.now(), send);
    expect(send.mock.calls.map(([sub]) => sub.user_id)).toEqual(['u2', 'u3']);
    expect(tally).toMatchObject({ users: 3, sent: 2, failed: 1 });
    load.fn = async () => ({});
  });

  it('starts no new user after the time budget and counts the rest as deferred', async () => {
    const { db, send } = threeUsers();
    const tally = await deliverReminders(db, Date.now(), send, { stopAt: Date.now() - 1 });
    expect(send).not.toHaveBeenCalled();
    expect(tally).toMatchObject({ users: 0, deferred: 3 });
  });

  it('starts at the given place in the list and wraps around, so nobody is always last', async () => {
    const { db, send } = threeUsers();
    await deliverReminders(db, Date.now(), send, { startAt: 4 });
    expect(send.mock.calls.map(([sub]) => sub.user_id)).toEqual(['u2', 'u3', 'u1']);
  });
});
