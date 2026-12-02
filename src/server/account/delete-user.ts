import 'server-only';
import { createAdminClient } from '@/server/supabase/admin';

/**
 * Deletes the account: auth.admin.deleteUser removes auth.users, and every row of the student's
 * cascades from profiles (each table's user_id references profiles on delete cascade; pgTAP
 * checks that for every table). The admin client is used here and nowhere else in the app
 * (design §5: sync, cron, account deletion).
 */
export async function deleteUserAccount(userId: string): Promise<{ ok: boolean }> {
  const { error } = await createAdminClient().auth.admin.deleteUser(userId);
  return { ok: !error };
}
