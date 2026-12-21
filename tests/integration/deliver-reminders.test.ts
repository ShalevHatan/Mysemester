import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deliverReminders, type PushPayload, type PushSubscriptionRow, type SendPush } from '@/app/api/cron/reminders/deliver';
import { createAdminClient } from '@/server/supabase/admin';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

// Acceptance scenario 13, without a real device: one push per reminder per device, a done item
// pushes nothing, snoozing allows one more, and an expired subscription is retired.
const admin = createAdminClient();
let user: TestUser;
let other: TestUser;
let courseId: string;
let itemId: string;
const NOW = Date.now();

/** A stand-in for the push sender: records what it was asked to send and answers `result`. */
function recorder(result: 'ok' | 'gone' | 'failed' = 'ok') {
  const sent: { sub: PushSubscriptionRow; payload: PushPayload }[] = [];
  const send: SendPush = async (sub, payload) => {
    sent.push({ sub, payload });
    return result;
  };
  return { sent, send };
}
/** Only the pushes to this test's user. */
const mine = <T extends { sub: PushSubscriptionRow }>(sent: T[]) => sent.filter((s) => s.sub.user_id === user.id);

beforeAll(async () => {
  [user, other] = await Promise.all([createTestUser('push'), createTestUser('push-other')]);
  const c = await admin.from('courses').insert({ user_id: user.id, name: 'קורס דחיפה', color: '#123456' }).select('id').single();
  courseId = c.data!.id;
  const a = await admin
    .from('assignments')
    .insert({
      user_id: user.id,
      course_id: courseId,
      source: 'moodle',
      source_uid: `push-${NOW}`,
      kind: 'assignment',
      title: 'מטלה באיחור',
      due_at: new Date(NOW - 2 * 3_600_000).toISOString(),
    })
    .select('id')
    .single();
  itemId = a.data!.id;
  await admin.from('push_subscriptions').insert({ user_id: user.id, endpoint: `https://fcm.googleapis.com/fcm/send/test-${NOW}`, p256dh: 'k', auth: 'a' });
});

afterAll(async () => {
  await Promise.all([user, other].filter(Boolean).map((u) => deleteTestUser(u.id)));
});

describe('deliverReminders', () => {
  it('pushes an overdue open item once, with a generic message that links to its course', async () => {
    const first = recorder();
    await deliverReminders(admin, NOW, first.send);
    expect(mine(first.sent)).toHaveLength(1);
    expect(mine(first.sent)[0].payload).toMatchObject({
      body: 'יש פריט לימודים שדורש תשומת לב',
      url: `/courses/${courseId}#tasks`,
    });
    expect(JSON.stringify(mine(first.sent)[0].payload)).not.toContain('מטלה באיחור');

    const again = recorder();
    await deliverReminders(admin, NOW, again.send);
    expect(mine(again.sent)).toHaveLength(0);
  });

  it('after "דחה למחר" nothing is sent until tomorrow, then once more', async () => {
    const key = `overdue_open:${itemId}:${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(NOW - 2 * 3_600_000))}`;
    await admin.from('reminder_states').insert({ user_id: user.id, reminder_key: key, snoozed_until: new Date(NOW + 3_600_000).toISOString(), snooze_count: 1 });
    const during = recorder();
    await deliverReminders(admin, NOW, during.send);
    expect(mine(during.sent)).toHaveLength(0);
    const after = recorder();
    await deliverReminders(admin, NOW + 2 * 3_600_000, after.send);
    expect(mine(after.sent)).toHaveLength(1);
  });

  it('a done item makes no push', async () => {
    await admin.from('assignments').update({ status: 'done' }).eq('id', itemId);
    const r = recorder();
    await deliverReminders(admin, NOW + 3 * 3_600_000, r.send);
    expect(mine(r.sent)).toHaveLength(0);
    await admin.from('assignments').update({ status: 'not_started' }).eq('id', itemId);
  });

  it('a failed send is retried next run; an expired subscription is retired', async () => {
    await admin.from('reminder_states').delete().eq('user_id', user.id);
    await admin.from('push_deliveries').delete().eq('user_id', user.id);
    const failing = recorder('failed');
    await deliverReminders(admin, NOW, failing.send);
    expect(mine(failing.sent)).toHaveLength(1);
    const retry = recorder('gone');
    await deliverReminders(admin, NOW, retry.send);
    expect(mine(retry.sent)).toHaveLength(1);
    const sub = await admin.from('push_subscriptions').select('expired_at').eq('user_id', user.id).single();
    expect(sub.data!.expired_at).not.toBeNull();
    const none = recorder();
    await deliverReminders(admin, NOW, none.send);
    expect(mine(none.sent)).toHaveLength(0);
  });
});
