import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@/lib/supabase/database.types';
import { deliverReminders } from './deliver';

const reminders = vi.hoisted(() => ({ active: [] as { deliveryKey: string; key: string; courseId: string }[] }));
vi.mock('@/server/reminders/load', () => ({ loadReminderInput: async () => ({}) }));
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
    expect(tally).toEqual({ users: 0, sent: 0, gone: 0, failed: 0, skipped: 1 });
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
});
