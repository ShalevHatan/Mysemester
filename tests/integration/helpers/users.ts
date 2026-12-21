// No Vitest imports on purpose: Playwright global setup (Task 5) loads this file too.
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/database.types';

const NO_SESSION = { persistSession: false, autoRefreshToken: false } as const;

/** The variable, or an error that says how to start the test stack. */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing ${name}. Start the test stack and write .env.test: npm run db:test:start && npm run db:test:env`,
    );
  }
  return value;
}

function url(): string {
  return requireEnv('NEXT_PUBLIC_SUPABASE_URL');
}

/** A client with the secret key: it bypasses row security, to seed rows and read them back. */
function adminClient(): SupabaseClient<Database> {
  return createClient<Database>(url(), requireEnv('SUPABASE_SECRET_KEY'), { auth: NO_SESSION });
}

export type TestUser = {
  id: string;
  email: string;
  password: string;
  client: SupabaseClient<Database>;
};

/** An unauthenticated client using the publishable key. */
export function createAnonClient(): SupabaseClient<Database> {
  return createClient<Database>(url(), requireEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    auth: NO_SESSION,
  });
}

/**
 * A confirmed test student, signed in. By default they have already seen the first sign-in guide
 * (`/welcome`), so a test that opens the home page stays there; pass `welcomed: false` for a
 * student who signs in for the very first time.
 */
export async function createTestUser(label: string, { welcomed = true }: { welcomed?: boolean } = {}): Promise<TestUser> {
  const safeLabel = label.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  const email = `rls-${safeLabel}-${randomBytes(6).toString('hex')}@example.test`;
  const password = randomUUID();

  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createTestUser failed: ${error?.message ?? 'no user'}`);
  if (welcomed) {
    const seen = await adminClient().from('profiles').update({ welcome_seen_at: new Date().toISOString() }).eq('id', data.user.id);
    if (seen.error) throw new Error(`createTestUser failed: ${seen.error.message}`);
  }

  const client = createAnonClient();
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) {
    await deleteTestUser(data.user.id);
    throw new Error(`test user sign-in failed: ${signIn.error.message}`);
  }
  return { id: data.user.id, email, password, client };
}

/** Deletes a user made by createTestUser. */
export async function deleteTestUser(id: string): Promise<void> {
  const { error } = await adminClient().auth.admin.deleteUser(id);
  if (error) throw new Error(`deleteTestUser failed: ${error.message}`);
}

/**
 * Deletes every demo (anonymous) account in the test stack and says how many. A test that enters
 * through /demo makes one, and nothing else removes it: the hourly cleanup waits 2 hours.
 */
export async function deleteDemoAccounts(): Promise<number> {
  const admin = adminClient();
  const ids: string[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`deleteDemoAccounts failed: ${error.message}`);
    for (const u of data.users) if (u.is_anonymous) ids.push(u.id);
    if (data.users.length < 200) break;
  }
  for (const id of ids) await deleteTestUser(id);
  return ids.length;
}
