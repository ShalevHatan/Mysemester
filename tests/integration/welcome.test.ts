import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

let student: TestUser;
beforeAll(async () => {
  student = await createTestUser('welcome', { welcomed: false });
});
afterAll(async () => {
  if (student) await deleteTestUser(student.id);
});

describe('mark_welcome_seen', () => {
  it('stamps the student\'s own profile, once, through their own session', async () => {
    const before = await student.client.from('profiles').select('welcome_seen_at').single();
    expect(before.data?.welcome_seen_at).toBeNull();
    const call = await student.client.rpc('mark_welcome_seen');
    expect(call.error).toBeNull();
    const after = await student.client.from('profiles').select('welcome_seen_at').single();
    expect(after.data?.welcome_seen_at).not.toBeNull();
    await student.client.rpc('mark_welcome_seen');
    const again = await student.client.from('profiles').select('welcome_seen_at').single();
    expect(again.data?.welcome_seen_at).toBe(after.data?.welcome_seen_at);
  });
});
