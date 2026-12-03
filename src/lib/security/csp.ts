// Content Security Policy and the static security headers (stage 12, ADR-0015).
// No imports: next.config.ts and the proxy both load this file.

/** `turnstile`: the page shows the Cloudflare Turnstile CAPTCHA (the demo, when it is configured). */
export type CspInput = { nonce: string; supabaseUrl: string; isDev: boolean; turnstile?: boolean };

const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

/**
 * A fresh policy per request (the nonce comes from the proxy). Next reads the nonce from the
 * request's Content-Security-Policy header and puts it on its own scripts.
 *   script-src   by nonce only; 'strict-dynamic' lets those scripts load the page's chunks.
 *   style-src    inline styles are allowed: course colors are style attributes, and the toast
 *                library adds a <style> element. A style cannot run code.
 *   connect-src  the browser talks only to this app; Supabase is called from the server.
 *   form-action  the Google sign-in form is answered with a redirect to Supabase and then to
 *                Google, and browsers apply form-action to those redirects when the form is
 *                submitted without JavaScript.
 *   frame-src    only on a page with the CAPTCHA: the widget is a frame from Cloudflare. Its
 *                script is added by our own code ('strict-dynamic'); the host is also named in
 *                script-src for browsers that do not know 'strict-dynamic'.
 */
export function buildCsp({ nonce, supabaseUrl, isDev, turnstile = false }: CspInput): string {
  const supabaseOrigin = new URL(supabaseUrl).origin;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}${turnstile ? ` ${TURNSTILE_ORIGIN}` : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${supabaseOrigin} https://accounts.google.com`,
    "frame-ancestors 'none'",
    ...(turnstile ? [`frame-src ${TURNSTILE_ORIGIN}`] : []),
  ].join('; ');
}

/** Sent with every response (next.config.ts). The nonce-based policy is added by the proxy. */
export const SECURITY_HEADERS: { key: string; value: string }[] = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // The older form of frame-ancestors 'none', for responses the proxy does not see (static files).
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), browsing-topics=()',
  },
];
