import { NextResponse } from 'next/server';
import { isSameOriginRequest } from '@/lib/auth/origin';
import { publicEnv } from '@/lib/env';
import { createSupabaseServerClient } from '@/server/supabase/server';

/** Signs the student out, on this device or on all of them, and sends them to /login. */
export async function POST(request: Request) {
  // Another site must not be able to sign the student out (logout CSRF).
  if (!isSameOriginRequest(request.headers, publicEnv.siteUrl)) return new NextResponse(null, { status: 403 });

  // "יציאה מכל המכשירים" sends scope=global; anything else signs out this device only.
  const form = await request.formData().catch(() => null);
  const everywhere = form?.get('scope') === 'global';
  // signed_out=1 lets the login page tell this browser's other tabs (DocumentBoundary).
  let path = '/login?signed_out=1';
  try {
    const supabase = await createSupabaseServerClient();
    if (everywhere) {
      // Revokes every session of the user. On an error auth-js keeps the local session, so this
      // device is signed out locally below and the user is told the rest may not have happened.
      const { error } = await supabase.auth.signOut({ scope: 'global' });
      if (error) {
        await supabase.auth.signOut({ scope: 'local' });
        path = '/login?error=unknown';
      }
    } else {
      // Device-local: auth-js removes the local session (cookies) before the revoke request,
      // so a returned network/5xx error does not leave this device signed in.
      await supabase.auth.signOut({ scope: 'local' });
    }
  } catch {
    // Thrown from session removal, so cookies may have survived. Tell the user instead of hiding it.
    path = '/login?error=unknown';
  }
  return NextResponse.redirect(new URL(path, publicEnv.siteUrl), 303);
}
