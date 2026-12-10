import 'server-only';
import { createAdminClient } from '@/server/supabase/admin';

/** What public.admin_stats() returns (migration 20261222000000_admin_dashboard). Counts only, no user data. */
export type AdminStats = {
  generated_at: string;
  tracking_since: string | null;
  today: { active: number; active_yesterday: number; active_7d: number; active_30d: number };
  users: { total: number; new_7d: number; new_30d: number; last_sign_in_at: string | null };
  demo: { today: number; last_7d: number; last_30d: number; active_now: number; capacity: number };
  usage: { moodle: number; yedion: number; push_users: number; push_sent_7d: number };
  health: {
    syncs_24h: number;
    success_24h: number;
    errors_24h: number;
    skipped_24h: number;
    top_error: string | null;
    last_success_at: string | null;
    failing_sources: number;
  };
  series: { day: string; users: number; demo: number }[];
};

/** Call only after requireOwner(): the service key reads across every account. */
export async function loadAdminStats(): Promise<AdminStats> {
  const { data, error } = await createAdminClient().rpc('admin_stats');
  if (error || !data) throw new Error(`admin_stats failed: ${error?.message ?? 'no data'}`);
  return data as AdminStats;
}

/** One row of public.admin_users() (migration 20261223000000_admin_users). Real users only. */
export type AdminUser = { name: string | null; email: string | null; created_at: string; last_visit: string | null; sources: number };

/** Call only after requireOwner(): names and emails of every registered user. */
export async function loadAdminUsers(): Promise<AdminUser[]> {
  const { data, error } = await createAdminClient().rpc('admin_users');
  if (error || !data) throw new Error(`admin_users failed: ${error?.message ?? 'no data'}`);
  return data;
}
