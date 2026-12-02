import type { CookieOptions } from '@supabase/ssr';

/**
 * The auth cookies are read and written only on the server (there is no Supabase client in the
 * browser), so page scripts never need them: httpOnly. Lax keeps them off cross-site POSTs.
 * Secure whenever the site itself is https (always in production; local http would drop it).
 */
export function hardenCookie(options: CookieOptions | undefined, siteUrl: string): CookieOptions {
  return { ...options, httpOnly: true, sameSite: 'lax', secure: siteUrl.startsWith('https:') };
}
