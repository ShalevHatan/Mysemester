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

/**
 * requireUser(), plus a question to the Auth server: is this session still alive?
 * getClaims() checks the token's signature on its own, so a token copied before a sign-out
 * keeps passing it until it expires (up to an hour). Use this in actions that cannot be undone
 * or that reach outside the app (deleting the account, connecting a source).
 */
export async function requireLiveUser() {
  const claims = await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || data.user?.id !== claims.sub) redirect('/login');
  return claims;
}
