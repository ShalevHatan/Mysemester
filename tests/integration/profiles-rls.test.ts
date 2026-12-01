import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';
import { createAnonClient, createTestUser, deleteTestUser, type TestUser } from './helpers/users';

describe('profiles RLS through the API', () => {
  const created: string[] = [];
  let a: TestUser;
  let b: TestUser;

  beforeAll(async () => {
    a = await createTestUser('a');
    created.push(a.id);
    b = await createTestUser('b');
    created.push(b.id);
  });

  afterAll(async () => {
    await Promise.allSettled(created.map((id) => deleteTestUser(id)));
  });

  it('a signed-in student reads exactly one profile, their own', async () => {
    const { data, error } = await a.client.from('profiles').select('id, email');
    expect(error).toBeNull();
    expect(data).toEqual([{ id: a.id, email: a.email }]);
  });

  it("a student gets no row when selecting another student's profile by id", async () => {
    const { data, error } = await a.client.from('profiles').select('id').eq('id', b.id);
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('an anonymous client reads no profiles', async () => {
    // Either outcome is safe: no table grant for anon (permission denied) or RLS filtering to zero rows.
    const { data } = await createAnonClient().from('profiles').select('id');
    expect(data ?? []).toEqual([]);
  });

  it('deleting a user removes their profile', async () => {
    const victim = await createTestUser('del');
    created.push(victim.id);
    const admin = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SECRET_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    const before = await admin.from('profiles').select('id').eq('id', victim.id);
    expect(before.data).toHaveLength(1);

    await deleteTestUser(victim.id);

    const after = await admin.from('profiles').select('id').eq('id', victim.id);
    expect(after.error).toBeNull();
    expect(after.data).toEqual([]);
  });
});
