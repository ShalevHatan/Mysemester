import { describe, expect, it } from 'vitest';
import { cleanupDemoAccounts, demoIsFull, seedDemo } from '@/server/demo/seed-demo';
import { createAdminClient } from '@/server/supabase/admin';
import { createAnonClient, createTestUser, deleteDemoAccounts, deleteTestUser } from './helpers/users';

describe('demo accounts', () => {
  it('seeds a private copy of made-up data for an anonymous visitor', async () => {
    const anon = createAnonClient();
    const { data, error } = await anon.auth.signInAnonymously();
    expect(error).toBeNull();
    const id = data.user!.id;
    expect(await seedDemo(id)).toEqual({ ok: true });
    // The visitor reads their own copy through RLS.
    const courses = await anon.from('courses').select('name');
    expect(courses.data?.length).toBe(4);
    const items = await anon.from('assignments').select('id');
    expect(items.data?.length).toBeGreaterThan(5);
    // The activity says who did what: the items came "from the sync", the note and the practice are the student's.
    const activity = await anon.from('activity_log').select('kind, actor');
    const actors = (kind: string) => [...new Set(activity.data?.filter((a) => a.kind === kind).map((a) => a.actor))];
    expect(actors('item_added')).toEqual(['sync']);
    expect(actors('note_added')).toEqual(['user']);
    expect(actors('sheet_added')).toEqual(['user']);
    await createAdminClient().auth.admin.deleteUser(id);
  });

  it('cleanup deletes anonymous accounts older than 2 hours, never real ones', async () => {
    const admin = createAdminClient();
    const anon = createAnonClient();
    const { data } = await anon.auth.signInAnonymously();
    const demoId = data.user!.id;
    await seedDemo(demoId);
    const real = await createTestUser('not-demo');

    // Now: nothing is old enough.
    await cleanupDemoAccounts(new Date());
    expect((await admin.auth.admin.getUserById(demoId)).data.user).not.toBeNull();

    // Two hours and a bit later: the demo goes, with its rows; the real account stays.
    await cleanupDemoAccounts(new Date(Date.now() + 2.5 * 60 * 60 * 1000));
    expect((await admin.auth.admin.getUserById(demoId)).data.user).toBeNull();
    const left = await admin.from('courses').select('id', { count: 'exact', head: true }).eq('user_id', demoId);
    expect(left.count).toBe(0);
    expect((await admin.auth.admin.getUserById(real.id)).data.user).not.toBeNull();
    await deleteTestUser(real.id);
  });

  it('the Auth server makes at most 5 demo accounts at a time, and says so', async () => {
    await deleteDemoAccounts();
    for (let n = 1; n <= 5; n++) {
      const { error } = await createAnonClient().auth.signInAnonymously();
      expect(error).toBeNull();
    }
    expect(await demoIsFull()).toBe(true);
    const sixth = await createAnonClient().auth.signInAnonymously();
    expect(sixth.error).not.toBeNull();
    expect(sixth.data.user).toBeNull();
    expect(await deleteDemoAccounts()).toBe(5);
    expect(await demoIsFull()).toBe(false);
  });
});
