import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { publicEnv } from '@/lib/env';
import type { Database } from '@/lib/supabase/database.types';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { isUuid } from '@/domain/uuid';
import { hardenCookie } from './cookie-options';

const VISIT_COOKIE = 'visit_day';

// The service worker and the manifest are fetched by the browser itself, signed in or not,
// and robots.txt by crawlers.
export const PUBLIC_PATHS = ['/login', '/privacy', '/demo', '/auth/callback', '/api/cron/sync', '/api/cron/reminders', '/api/cron/demo-cleanup', '/api/health', '/sw.js', '/manifest.webmanifest', '/robots.txt', '/icon.png', '/apple-icon.png'];

/** A path that needs no session: a public path itself, or anything under it. */
function isPublic(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Refreshes the auth cookies and applies the signed-in / signed-out redirects. */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  // Cache headers that @supabase/ssr hands to setAll; they must travel with every redirect too.
  let cacheHeaders: Record<string, string> = {};

  const supabase = createServerClient<Database>(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, hardenCookie(options, publicEnv.siteUrl)));
        cacheHeaders = { ...cacheHeaders, ...headers };
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Do not run code between createServerClient and getClaims(): it validates the JWT and refreshes cookies.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);
  const { pathname } = request.nextUrl;

  // One visit per real user per Israel day, for the owner's dashboard (ADR-0019). The cookie keeps
  // this to one database call a day. Its result is ignored: a failure loses one visit from the count,
  // and must neither block the page nor turn into a call on every request.
  const today = jerusalemDay(new Date());
  if (signedIn && data?.claims.is_anonymous !== true && request.cookies.get(VISIT_COOKIE)?.value !== today) {
    await supabase.rpc('record_visit');
    response.cookies.set(VISIT_COOKIE, today, hardenCookie({ path: '/', maxAge: 2 * 24 * 60 * 60 }, publicEnv.siteUrl));
  }

  const redirectTo = (path: string): NextResponse => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = '';
    // 307 would make the browser replay a POST against the target; only GET/HEAD keep the method safely.
    const status = request.method === 'GET' || request.method === 'HEAD' ? 307 : 303;
    const redirect = NextResponse.redirect(url, status);
    // Keep any refreshed auth cookies and cache headers on the redirect.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    Object.entries(cacheHeaders).forEach(([key, value]) => redirect.headers.set(key, value));
    return redirect;
  };

  // Server Actions are POSTs (only POST is exempt) to the page route and must verify auth themselves (requireUser());
  // redirecting them would end in an UnrecognizedActionError crash screen.
  if (!signedIn && !isPublic(pathname) && !(request.method === 'POST' && request.headers.has('next-action'))) return redirectTo('/login');
  if (signedIn && pathname === '/login') return redirectTo('/');
  // A signed-in visitor has no use for the demo page (startDemo refuses them too). Page loads only:
  // the demo form posts a Server Action to /demo, and redirecting that would crash it.
  if (signedIn && pathname === '/demo' && (request.method === 'GET' || request.method === 'HEAD')) return redirectTo('/');

  // A page that must answer 404 is decided here, before it starts streaming: by then the 200 is sent
  // and notFound() in the page can no longer change it. The pages still check again themselves
  // (requireOwner, and the flag in /login/password) in case this ever stops running.
  // - The owner's dashboard (ADR-0019), for anyone but the owner.
  // - The tests' password sign-in, wherever it is switched off (never on when hosted).
  const missingPage = (): NextResponse => {
    const url = request.nextUrl.clone();
    // No route has this path, so Next renders the not-found page.
    url.pathname = '/_no-such-page';
    const missing = NextResponse.rewrite(url, { status: 404 });
    response.cookies.getAll().forEach((cookie) => missing.cookies.set(cookie));
    Object.entries(cacheHeaders).forEach(([key, value]) => missing.headers.set(key, value));
    return missing;
  };

  const owner = process.env.OWNER_USER_ID;
  const ownerOnly = (pathname === '/admin' || pathname.startsWith('/admin/')) && (!owner || data?.claims.sub !== owner);
  const passwordOff = pathname === '/login/password' && !publicEnv.enablePasswordLogin;
  if (ownerOnly || passwordOff) return missingPage();

  // - A course's page and its report, for a course the student does not have (a wrong or old link,
  //   an archived course). Asked on a page load only: a Server Action posts to the same path, and the
  //   router's own fetches (a prefetch, a move between pages) would each cost a database call; for
  //   those the page's own notFound() shows the same page.
  const courseId = /^\/(?:courses|reports)\/([^/]+)$/.exec(pathname)?.[1];
  const pageLoad = (request.method === 'GET' || request.method === 'HEAD') && (request.headers.get('sec-fetch-dest') ?? 'document') === 'document';
  if (courseId !== undefined && pageLoad) {
    if (!isUuid(courseId)) return missingPage();
    // The same course the pages look for (row-level security keeps it to this student's).
    const course = await supabase.from('courses').select('id').eq('id', courseId).is('archived_at', null).maybeSingle();
    // On an error the page loads and says so itself.
    if (!course.error && !course.data) return missingPage();
  }
  return response;
}
