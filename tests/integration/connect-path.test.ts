import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { encryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { createAdminClient } from '@/server/supabase/admin';
import { runSourceSync } from '@/sync/run-source-sync';
import { createTestUser, deleteTestUser, type TestUser } from './helpers/users';

const FIXTURE = readFileSync('fixtures/moodle/2026-11-29.ics', 'utf8');
const URL_TEXT =
  'https://moodle27.braude.ac.il/calendar/export_execute.php?userid=1&authtoken=connecttoken00&preset_what=all&preset_time=recentupcoming';

describe('the user connect path (as connectMoodleSource does it)', () => {
  let user: TestUser;
  beforeAll(async () => {
    user = await createTestUser('connect');
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await deleteTestUser(user.id);
  });

  it('user inserts the source, seals the link with AAD, saves it by RPC; the admin sync adds 8 assignments', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

    // 1. The user's own session inserts the source row (RLS).
    const inserted = await user.client
      .from('calendar_sources')
      .insert({ user_id: user.id, kind: 'moodle', url_host: 'moodle27.braude.ac.il' })
      .select('id')
      .single();
    expect(inserted.error).toBeNull();
    const sourceId = inserted.data!.id;

    // 2. Seal with the row-bound AAD and 3. save through the definer RPC, as the user.
    const sealed = encryptSecret(URL_TEXT, loadTokenKey(), 1, `${user.id}:${sourceId}`);
    const put = await user.client.rpc('put_source_secret', {
      p_source_id: sourceId,
      p_ciphertext: sealed.ciphertext,
      p_iv: sealed.iv,
      p_auth_tag: sealed.authTag,
      p_key_version: sealed.keyVersion,
    });
    expect(put.error).toBeNull();

    // 4. The sync service (admin) decrypts what the user stored and applies the export.
    const fetchImpl = (async () =>
      new Response(FIXTURE, {
        status: 200,
        headers: { 'content-type': 'text/calendar; charset=utf-8' },
      })) as unknown as typeof fetch;
    const r = await runSourceSync(sourceId, { fetchImpl, minInterval: '2 minutes' });
    expect(r).toEqual({
      outcome: 'success',
      counts: { added: 8, updated: 0, dueChanged: 0, missingFlagged: 0, skipped: 0, seen: 8 },
    });

    // The user sees their 8 assignments through RLS.
    const mine = await user.client.from('assignments').select('id', { count: 'exact', head: true });
    expect(mine.count).toBe(8);
    const admin = createAdminClient();
    const src = await admin.from('calendar_sources').select('status, last_success_at').eq('id', sourceId).single();
    expect(src.data?.status).toBe('active');
    expect(src.data?.last_success_at).not.toBeNull();
  });
});
