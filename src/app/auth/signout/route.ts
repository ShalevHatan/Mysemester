import { NextResponse } from 'next/server';
import { publicEnv } from '@/lib/env';
import { createSupabaseServerClient } from '@/server/supabase/server';

export async function POST() {
  let path = '/login';
  try {
    const supabase = await createSupabaseServerClient();
    // Device-local: auth-js removes the local session (cookies) before the revoke request,
    // so a returned network/5xx error does not leave this device signed in.
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Thrown from session removal, so cookies may have survived. Tell the user instead of hiding it.
    path = '/login?error=unknown';
  }
  return NextResponse.redirect(new URL(path, publicEnv.siteUrl), 303);
}
