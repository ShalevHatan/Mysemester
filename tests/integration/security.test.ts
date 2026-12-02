import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAnonClient, createTestUser, deleteTestUser, type TestUser } from './helpers/users';

// Stage 12, through the public API with a student's own session (what an attacker with an
// account can reach directly, around the app's Server Actions).
describe('security hardening through the API', () => {
  let student: TestUser;

  beforeAll(async () => {
    student = await createTestUser('security');
  });
  afterAll(async () => {
    if (student) await deleteTestUser(student.id);
  });

  it('refuses a push subscription whose endpoint is not a push service', async () => {
    for (const endpoint of ['https://attacker.example/hook', 'https://169.254.169.254/latest/meta-data', 'https://fcm.googleapis.com.attacker.example/x']) {
      const { error } = await student.client.from('push_subscriptions').insert({ endpoint, p256dh: 'key', auth: 'secret' });
      expect(error?.code, endpoint).toBe('23514');
    }
    const ok = await student.client
      .from('push_subscriptions')
      .insert({ endpoint: `https://fcm.googleapis.com/fcm/send/security-${student.id}`, p256dh: 'key', auth: 'secret' });
    expect(ok.error).toBeNull();
  });

  it('stops at ten devices', async () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      endpoint: `https://fcm.googleapis.com/fcm/send/cap-${student.id}-${i}`,
      p256dh: 'key',
      auth: 'secret',
    }));
    const { error } = await student.client.from('push_subscriptions').insert(rows);
    expect(error?.code).toBe('54000');
    const { data } = await student.client.from('push_subscriptions').select('id');
    expect(data).toHaveLength(1);
  });

  it('cannot create courses, write its profile, or touch sync bookkeeping and secrets', async () => {
    const course = await student.client.from('courses').insert({ user_id: student.id, name: 'x', color: '#000000' });
    expect(course.error?.code).toBe('42501');
    const profile = await student.client.from('profiles').update({ email: 'x@example.test' }).eq('id', student.id);
    expect(profile.error?.code).toBe('42501');
    const run = await student.client.from('sync_runs').delete().eq('user_id', student.id);
    expect(run.error?.code).toBe('42501');
    const secret = await student.client.from('calendar_source_secrets').delete().eq('user_id', student.id);
    expect(secret.error?.code).toBe('42501');
  });

  // What requireLiveUser() relies on (review L-3): a signed-out session's token still passes a
  // signature check until it expires, and only the Auth server knows the session is gone.
  it('a signed-out session is refused by the Auth server while its token is still validly signed', async () => {
    const user = await createTestUser('signed-out');
    try {
      const token = (await user.client.auth.getSession()).data.session!.access_token;
      await user.client.auth.signOut({ scope: 'local' });
      const anon = createAnonClient();
      expect((await anon.auth.getClaims(token)).data?.claims.sub).toBe(user.id);
      const asked = await anon.auth.getUser(token);
      expect(asked.error).not.toBeNull();
      expect(asked.data.user).toBeNull();
    } finally {
      await deleteTestUser(user.id);
    }
  });
});
