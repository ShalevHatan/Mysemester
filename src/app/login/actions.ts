'use server';

import { redirect } from 'next/navigation';
import { publicEnv } from '@/lib/env';
import type { LoginErrorCode } from '@/lib/auth/messages';
import { createSupabaseServerClient } from '@/server/supabase/server';

export type PasswordLoginState = { error: LoginErrorCode | null };

export async function signInWithGoogle(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    // Built from the configured site URL, never from the Host header.
    options: { redirectTo: `${publicEnv.siteUrl}/auth/callback` },
  });
  if (error || !data.url) redirect('/login?error=unknown');
  redirect(data.url);
}

export async function signInWithPassword(
  _prev: PasswordLoginState,
  formData: FormData,
): Promise<PasswordLoginState> {
  // Local and CI only. Also disabled at the provider in the hosted project.
  if (!publicEnv.enablePasswordLogin) return { error: 'unknown' };

  const email = formData.get('email');
  const password = formData.get('password');
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return { error: 'invalid_credentials' };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: error.code === 'invalid_credentials' ? 'invalid_credentials' : 'unknown' };

  redirect('/');
}
