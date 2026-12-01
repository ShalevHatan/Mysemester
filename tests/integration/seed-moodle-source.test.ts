import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { createAdminClient } from '@/server/supabase/admin';
import { seedMoodleSource, SEED_URL } from './helpers/sources';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

describe('seedMoodleSource', () => {
  let user: TestUser;
  beforeAll(async () => {
    user = await createTestUser('seed-source');
  });
  afterAll(async () => {
    await deleteTestUser(user.id);
  });

  it('writes a secret the app can decrypt with the row AAD, and the fixture items', async () => {
    const { sourceId } = await seedMoodleSource(user.id);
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
    expect(plain).toBe(SEED_URL);
    const { count } = await admin.from('assignments').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
    expect(count).toBe(8);
  });

  it('is idempotent: a second call reuses the source and leaves one secret and 8 assignments', async () => {
    const other = await createTestUser('seed-source-twice');
    try {
      const first = await seedMoodleSource(other.id);
      const second = await seedMoodleSource(other.id);
      expect(second.sourceId).toBe(first.sourceId);
      const admin = createAdminClient();
      const sources = await admin.from('calendar_sources').select('id', { count: 'exact', head: true }).eq('user_id', other.id);
      const secrets = await admin.from('calendar_source_secrets').select('source_id', { count: 'exact', head: true }).eq('user_id', other.id);
      const assignments = await admin.from('assignments').select('id', { count: 'exact', head: true }).eq('user_id', other.id);
      expect([sources.count, secrets.count, assignments.count]).toEqual([1, 1, 8]);
    } finally {
      await deleteTestUser(other.id);
    }
  });
});
