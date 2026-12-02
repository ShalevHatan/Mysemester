import type { NextRequest } from 'next/server';
import { publicEnv } from '@/lib/env';
import { buildCsp } from '@/lib/security/csp';
import { updateSession } from '@/server/supabase/proxy';

export async function proxy(request: NextRequest) {
  // A fresh nonce per request. Next reads it from the request's Content-Security-Policy header
  // and puts it on its own scripts; setting both headers here also discards any value a client sent.
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = buildCsp({ nonce, supabaseUrl: publicEnv.supabaseUrl, isDev: process.env.NODE_ENV === 'development' });
  request.headers.set('x-nonce', nonce);
  request.headers.set('Content-Security-Policy', csp);

  const response = await updateSession(request);
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
