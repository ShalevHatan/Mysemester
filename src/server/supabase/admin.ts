import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { publicEnv } from '@/lib/env';
import type { Database } from '@/lib/supabase/database.types';

/**
 * Service-role client: bypasses RLS. The only place SUPABASE_SECRET_KEY is read.
 * Lint allows importing it only from src/sync/** and src/app/api/cron/** (ADR-0001).
 */
export function createAdminClient(): SupabaseClient<Database> {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error('SUPABASE_SECRET_KEY is not set');
  return createClient<Database>(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
