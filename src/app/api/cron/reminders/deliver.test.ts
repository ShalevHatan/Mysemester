import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type { Database } from '@/lib/supabase/database.types';
import { deliverReminders } from './deliver';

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
});
