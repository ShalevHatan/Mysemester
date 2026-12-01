import 'server-only';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/server/supabase/server';

/** Verified claims of the signed-in user, or a redirect to /login. Call it in every protected page, Server Action and Route Handler. */
export async function requireUser() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect('/login');
  return data.claims;
}
