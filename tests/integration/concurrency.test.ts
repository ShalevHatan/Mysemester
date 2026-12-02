import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, rest, rows } from './helpers/rest';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

// The pre-launch security review's race probes, kept as tests (hunt-race-condition): the
// per-user limits and the definer functions hold when many requests arrive at once.
describe('limits and functions under concurrent requests', () => {
  let student: TestUser;
  let token: string;
  const courses: string[] = [];

  beforeAll(async () => {
    student = await createTestUser('concurrency');
    token = (await student.client.auth.getSession()).data.session!.access_token;
    for (const [name, code] of [['one', '11111'], ['two', null], ['three', null]] as const) {
      const r = await admin('courses', { method: 'POST', body: { user_id: student.id, name, code, color: '#123456' } });
      courses.push((rows(r)[0] as { id: string }).id);
    }
  });
  afterAll(async () => {
    if (student) await deleteTestUser(student.id);
  });

  const statuses = (replies: { status: number }[]) => replies.map((r) => r.status);

  it('forty inserts at once stop at the cap of ten', async () => {
    const replies = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        rest('push_subscriptions', { method: 'POST', token, prefer: 'return=minimal', body: { endpoint: `https://fcm.googleapis.com/fcm/send/race-${student.id}-${i}`, p256dh: 'k', auth: 's' } }),
      ),
    );
    const saved = rows(await admin(`push_subscriptions?user_id=eq.${student.id}&select=id`));
    expect(saved).toHaveLength(10);
    expect(statuses(replies).filter((s) => s === 201)).toHaveLength(10);
  });

  it('forty creates at once stop at the cap of five hundred', async () => {
    const filler = Array.from({ length: 495 }, (_, i) => ({ user_id: student.id, course_id: courses[0], source: 'manual', kind: 'task', title: `t${i}`, due_at: '2027-01-01T00:00:00Z' }));
    expect((await admin('assignments', { method: 'POST', prefer: 'return=minimal', body: filler })).status).toBe(201);
    const replies = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        rest('rpc/create_manual_item', { method: 'POST', token, body: { p_course_id: courses[0], p_kind: 'task', p_title: `r${i}`, p_due_at: '2027-01-01T00:00:00Z', p_client_request_id: randomUUID() } }),
      ),
    );
    const total = await admin(`assignments?user_id=eq.${student.id}&source=eq.manual&select=id`, { prefer: 'count=exact' });
    expect(total.headers.get('content-range')?.split('/')[1]).toBe('500');
    expect(statuses(replies).filter((s) => s === 200)).toHaveLength(5);
    await admin(`assignments?user_id=eq.${student.id}`, { method: 'DELETE', prefer: 'return=minimal' });
  });

  it('one client_request_id sent thirty times at once makes one item', async () => {
    const requestId = randomUUID();
    const replies = await Promise.all(
      Array.from({ length: 30 }, () =>
        rest('rpc/create_manual_item', { method: 'POST', token, body: { p_course_id: courses[0], p_kind: 'task', p_title: 'once', p_due_at: '2027-01-01T00:00:00Z', p_client_request_id: requestId } }),
      ),
    );
    expect(new Set(statuses(replies))).toEqual(new Set([200]));
    expect(new Set(replies.map((r) => r.body)).size).toBe(1);
    expect(rows(await admin(`assignments?user_id=eq.${student.id}&client_request_id=eq.${requestId}&select=id`))).toHaveLength(1);
  });

  it('opposite merges at once leave one course and lose nothing', async () => {
    const [, two, three] = courses;
    for (const course of [two, three]) await admin('notes', { method: 'POST', body: { user_id: student.id, course_id: course, body: `note of ${course}` } });
    const merge = (from: string, into: string) => rest('rpc/merge_courses', { method: 'POST', token, body: { p_from: from, p_into: into } });
    const replies = await Promise.all([...Array.from({ length: 8 }, () => merge(two, three)), ...Array.from({ length: 8 }, () => merge(three, two))]);
    expect(statuses(replies).filter((s) => s === 204)).toHaveLength(1);
    const left = rows(await admin(`courses?user_id=eq.${student.id}&id=in.(${two},${three})&select=id`)) as { id: string }[];
    expect(left).toHaveLength(1);
    const notes = rows(await admin(`notes?user_id=eq.${student.id}&select=course_id`)) as { course_id: string }[];
    expect(notes.map((n) => n.course_id)).toEqual([left[0].id, left[0].id]);
  });
});
