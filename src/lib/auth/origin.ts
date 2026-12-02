/**
 * CSRF check for a state-changing Route Handler (Server Actions get the same check from Next).
 * A browser sends Origin with every POST; it must be this site: the configured origin, or the
 * host the request itself was sent to (a deployment reached by another of its URLs). A request
 * with neither Origin nor a cross-site Sec-Fetch-Site did not come from a browser page, so it
 * cannot be a forged cross-site request.
 */
export function isSameOriginRequest(headers: Headers, siteUrl: string): boolean {
  const origin = headers.get('origin');
  if (origin === null) {
    const site = headers.get('sec-fetch-site');
    return site === null || site === 'same-origin' || site === 'none';
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.origin === new URL(siteUrl).origin) return true;
  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  return host !== null && parsed.host === host;
}
