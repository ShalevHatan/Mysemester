import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { createAdminClient } from '@/server/supabase/admin';
import { seedMoodleSource, seedYedionSource, YEDION_SEED_URL } from './helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

describe('seedYedionSource', () => {
  let user: TestUser;
  beforeAll(async () => {
    user = await createTestUser('seed-yedion');
  });
  afterAll(async () => {
    await deleteTestUser(user.id);
  });

  it('after Moodle: a decryptable secret, the fixture rows moved to `now`, and one unconfirmed physics alias', async () => {
    await seedMoodleSource(user.id);
    const now = new Date('2027-03-10T09:00:00Z');
    const { sourceId } = await seedYedionSource(user.id, now);
    const admin = createAdminClient();

    const { data } = await admin
      .from('calendar_source_secrets')
      .select('ciphertext, iv, auth_tag, key_version')
      .eq('source_id', sourceId)
      .single();
    const plain = decryptSecret(
      { ciphertext: data!.ciphertext, iv: data!.iv, authTag: data!.auth_tag, keyVersion: data!.key_version },
      loadTokenKey(),
      `${user.id}:${sourceId}`,
    );
    expect(plain).toBe(YEDION_SEED_URL);

    const run = await admin.from('sync_runs').select('counts').eq('source_id', sourceId).single();
    expect(run.data?.counts).toMatchObject({ sessions: 195, exams: 6 });

    // The fixture's 30.12 midterm (moed 2) is 29 days after its export day, so 29 days after `now`.
    const exams = await admin.from('exams').select('starts_at').eq('user_id', user.id).eq('moed', 2);
    expect(exams.data?.map((e) => new Date(e.starts_at).toISOString())).toEqual(['2027-04-08T15:00:00.000Z']);

    const pending = await admin
      .from('course_aliases')
      .select('raw_name')
      .eq('user_id', user.id)
      .eq('confirmed', false);
    expect(pending.data?.map((a) => a.raw_name)).toContain("פיזיקה להנדסת תכנה ל'");
  });
});
