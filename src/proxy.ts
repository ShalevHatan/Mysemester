import type { NextRequest } from 'next/server';
import { publicEnv } from '@/lib/env';
import { buildCsp } from '@/lib/security/csp';
import { updateSession } from '@/server/supabase/proxy';

export async function proxy(request: NextRequest) {
  // A fresh nonce per request. Next reads it from the request's Content-Security-Policy header
  // and puts it on its own scripts; setting both headers here also discards any value a client sent.
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  // The CAPTCHA frame is allowed on the one page that shows it, and only when it is configured.
  const turnstile = publicEnv.turnstileSiteKey !== null && request.nextUrl.pathname === '/demo';
  const csp = buildCsp({ nonce, supabaseUrl: publicEnv.supabaseUrl, isDev: process.env.NODE_ENV === 'development', turnstile });
  request.headers.set('x-nonce', nonce);
  request.headers.set('Content-Security-Policy', csp);

  const response = await updateSession(request);
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Everything but Next's own static files and the favicon. No exclusion by file extension: the
  // last segment of /courses/[id] is free text, so "/courses/x.png" is a page, not an image.
  matcher: ['/((?!_next/static/|_next/image|favicon\\.ico$).*)'],
};
