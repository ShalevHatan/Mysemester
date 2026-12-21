import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deliverReminders, type PushPayload, type PushSubscriptionRow, type SendPush } from '@/app/api/cron/reminders/deliver';
import { createAdminClient } from '@/server/supabase/admin';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

// A push on the day before every deadline, from 07:30 Jerusalem time: every kind with a deadline,
// Moodle or manual, once per device; nothing for a submitted, removed item or a quiz opening.
const admin = createAdminClient();
let user: TestUser;
let courseId: string;
const ids = new Map<string, string>();

const DUE = '2027-01-14T21:59:00Z'; // Thursday 23:59 in Jerusalem
const BEFORE = Date.parse('2027-01-13T05:29:00Z'); // Wednesday 07:29
const AFTER = Date.parse('2027-01-13T05:37:00Z'); // Wednesday 07:37, the first cron run after 07:30

/** A stand-in for the push sender: records what it was asked to send and answers 'ok'. */
function recorder() {
  const sent: { sub: PushSubscriptionRow; payload: PushPayload }[] = [];
  const send: SendPush = async (sub, payload) => {
    sent.push({ sub, payload });
    return 'ok';
  };
  return { sent, send, mine: () => sent.filter((s) => s.sub.user_id === user.id) };
}

beforeAll(async () => {
  user = await createTestUser('push-due');
  const c = await admin.from('courses').insert({ user_id: user.id, name: 'קורס מחר', color: '#123456' }).select('id').single();
  courseId = c.data!.id;
  const rows = [
    { name: 'assignment', source: 'moodle', kind: 'assignment' },
    { name: 'quiz_close', source: 'moodle', kind: 'quiz_close' },
    { name: 'manual task', source: 'manual', kind: 'task' },
    { name: 'submitted', source: 'moodle', kind: 'assignment', status: 'done' },
    { name: 'not relevant', source: 'manual', kind: 'task', status: 'not_relevant' },
    { name: 'removed', source: 'moodle', kind: 'assignment', removed_at: '2027-01-10T00:00:00Z' },
    { name: 'quiz opening', source: 'moodle', kind: 'quiz_open' },
  ];
  for (const { name, ...row } of rows) {
    const a = await admin
      .from('assignments')
      .insert({
        user_id: user.id,
        course_id: courseId,
        title: name,
        due_at: DUE,
        source_uid: row.source === 'moodle' ? `due-${name}-${user.id}` : null,
        ...row,
      })
      .select('id')
      .single();
    if (a.error) throw a.error;
    ids.set(name, a.data.id);
  }
  await admin.from('push_subscriptions').insert({ user_id: user.id, endpoint: `https://fcm.googleapis.com/fcm/send/due-${user.id}`, p256dh: 'k', auth: 'a' });
});

afterAll(async () => {
  if (user) await deleteTestUser(user.id);
});

describe('deliverReminders: due_tomorrow', () => {
  it('nothing before 07:30 on the day before', async () => {
    const r = recorder();
    await deliverReminders(admin, BEFORE, r.send);
    expect(r.mine()).toHaveLength(0);
  });

  it('from 07:30, one push for each open item with a deadline tomorrow, of any kind and source', async () => {
    const r = recorder();
    await deliverReminders(admin, AFTER, r.send);
    const tags = r.mine().map((s) => s.payload.tag).sort();
    expect(tags).toEqual(['assignment', 'quiz_close', 'manual task'].map((n) => `due_tomorrow:${ids.get(n)}:2027-01-14`).sort());
    expect(r.mine()[0].payload.url).toBe(`/courses/${courseId}#tasks`);
  });

  it('never twice for the same deadline on the same device', async () => {
    const r = recorder();
    await deliverReminders(admin, AFTER + 3_600_000, r.send);
    expect(r.mine()).toHaveLength(0);
  });

  it('an item marked as submitted after the push gets no further reminder before its deadline', async () => {
    await admin.from('push_deliveries').delete().eq('user_id', user.id);
    await admin.from('assignments').update({ status: 'done' }).eq('id', ids.get('assignment')!);
    const r = recorder();
    await deliverReminders(admin, AFTER + 7_200_000, r.send);
    expect(r.mine().map((s) => s.payload.tag)).not.toContain(`due_tomorrow:${ids.get('assignment')}:2027-01-14`);
    expect(r.mine()).toHaveLength(2);
  });
});
