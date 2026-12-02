import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { deleteUserAccount } from '@/server/account/delete-user';
import { createAdminClient } from '@/server/supabase/admin';
import { seedCalendar } from './helpers/calendar';
import { seedHomeItems } from './helpers/home-items';
import { seedMoodleSource, seedYedionSource } from './helpers/sources';
import { createTestUser } from './helpers/users';

/** Every public table with a user_id column, read from the generated types (so new tables are included). */
function tablesWithUserId(): string[] {
  const types = readFileSync('src/lib/supabase/database.types.ts', 'utf8');
  const pub = types.indexOf('"public": {');
  const tables = types.slice(types.indexOf('Tables: {', pub), types.indexOf('Views: {', pub));
  const out: string[] = [];
  for (const m of tables.matchAll(/"?([a-z_]+)"?: \{\s*Row: \{([^}]*)\}/g)) {
    if (/"?user_id"?:/.test(m[2])) out.push(m[1]);
  }
  return out;
}

describe('account deletion', () => {
  it('removes every row of the student from every table, and only theirs', async () => {
    const admin = createAdminClient();
    const [user, bystander] = await Promise.all([createTestUser('delete-me'), createTestUser('bystander')]);
    await seedMoodleSource(user.id);
    await seedYedionSource(user.id);
    await seedHomeItems(user.id);
    await seedCalendar(user.id);
    await seedMoodleSource(bystander.id);
    const tables = tablesWithUserId();
    expect(tables).toEqual(expect.arrayContaining(['courses', 'assignments', 'activity_log', 'push_subscriptions']));

    const before = await admin.from('assignments').select('id', { count: 'exact', head: true }).eq('user_id', user.id);
    expect(before.count).toBeGreaterThan(0);

    expect(await deleteUserAccount(user.id)).toEqual({ ok: true });

    for (const table of tables) {
      const r = await admin.from(table as 'courses').select('user_id', { count: 'exact', head: true }).eq('user_id', user.id);
      expect(r.error, table).toBeNull();
      expect(r.count, table).toBe(0);
    }
    const kept = await admin.from('courses').select('id', { count: 'exact', head: true }).eq('user_id', bystander.id);
    expect(kept.count).toBeGreaterThan(0);
    await deleteUserAccount(bystander.id);
  });
});
