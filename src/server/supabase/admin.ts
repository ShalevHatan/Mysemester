import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { publicEnv } from '@/lib/env';
import type { Database } from '@/lib/supabase/database.types';

/**
 * Service-role client: bypasses RLS. The only place SUPABASE_SECRET_KEY is read.
 * Lint limits who may import it (eslint.config.mjs; ADR-0001, ADR-0014, ADR-0019).
 */
export function createAdminClient(): SupabaseClient<Database> {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error('SUPABASE_SECRET_KEY is not set');
  return createClient<Database>(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
