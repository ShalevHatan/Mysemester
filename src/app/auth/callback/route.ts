import { NextResponse, type NextRequest } from 'next/server';
import { resolveCallback } from '@/lib/auth/callback';
import { publicEnv } from '@/lib/env';
import { createSupabaseServerClient } from '@/server/supabase/server';

export async function GET(request: NextRequest) {
  const to = (path: string) => NextResponse.redirect(new URL(path, publicEnv.siteUrl));

  const result = resolveCallback(request.nextUrl.searchParams);
  if (result.kind === 'error') return to(`/login?error=${result.code}`);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(result.authCode);
  if (error) return to('/login?error=exchange_failed');

  return to(result.next);
}
