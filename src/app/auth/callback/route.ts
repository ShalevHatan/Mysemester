import { NextResponse, type NextRequest } from 'next/server';
import { resolveCallback } from '@/lib/auth/callback';
import { publicEnv } from '@/lib/env';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

/**
 * Where the sign-in provider sends the student back: exchanges the code for a session and goes on
 * to the page they asked for, or back to /login with an error code.
 */
export async function GET(request: NextRequest) {
  const to = (path: string) => NextResponse.redirect(new URL(path, publicEnv.siteUrl));

  const result = resolveCallback(request.nextUrl.searchParams);
  // Failed sign-ins leave a trace: the code only, never the email or the provider's message.
  if (result.kind === 'error') {
    logEvent('auth.callback', { status: 'error', code: result.code });
    return to(`/login?error=${result.code}`);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(result.authCode);
  if (error) {
    logEvent('auth.callback', { status: 'error', code: error.code ?? 'exchange_failed' });
    return to('/login?error=exchange_failed');
  }

  return to(result.next);
}
