import { describe, expect, it } from 'vitest';
import { buildCsp, SECURITY_HEADERS } from './csp';

/** The policy as a map: each directive's name to its values. */
const parse = (csp: string) =>
  Object.fromEntries(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));

describe('buildCsp', () => {
  const csp = parse(buildCsp({ nonce: 'abc123', supabaseUrl: 'https://proj.supabase.co/', isDev: false }));

  it('allows scripts only by nonce', () => {
    expect(csp['script-src']).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
  });

  it('defaults to same-origin and forbids framing, plugins and a foreign base', () => {
    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'self'"]);
    expect(csp['connect-src']).toEqual(["'self'"]);
    expect(csp['img-src']).toEqual(["'self'", 'data:']);
  });

  it('lets the Google sign-in form follow its redirects (Supabase, then Google) and nothing else', () => {
    expect(csp['form-action']).toEqual(["'self'", 'https://proj.supabase.co', 'https://accounts.google.com']);
  });

  it('adds unsafe-eval only in development (React needs it there)', () => {
    expect(csp['script-src']).not.toContain("'unsafe-eval'");
    const dev = parse(buildCsp({ nonce: 'n', supabaseUrl: 'http://127.0.0.1:55321', isDev: true }));
    expect(dev['script-src']).toContain("'unsafe-eval'");
  });

  it('never allows inline scripts', () => {
    expect(csp['script-src']).not.toContain("'unsafe-inline'");
  });
});

describe('buildCsp with the CAPTCHA widget', () => {
  it('names no frame source and no outside script host by default', () => {
    const csp = parse(buildCsp({ nonce: 'n', supabaseUrl: 'https://proj.supabase.co', isDev: false }));
    expect(csp['frame-src']).toBeUndefined();
    expect(csp['script-src']).not.toContain('https://challenges.cloudflare.com');
  });

  it('lets the Turnstile script and its frame in when asked, and nothing else', () => {
    const csp = parse(buildCsp({ nonce: 'n', supabaseUrl: 'https://proj.supabase.co', isDev: false, turnstile: true }));
    expect(csp['frame-src']).toEqual(['https://challenges.cloudflare.com']);
    expect(csp['script-src']).toEqual(["'self'", "'nonce-n'", "'strict-dynamic'", 'https://challenges.cloudflare.com']);
    expect(csp['connect-src']).toEqual(["'self'"]);
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
  });
});

describe('SECURITY_HEADERS', () => {
  const headers = Object.fromEntries(SECURITY_HEADERS.map((h) => [h.key, h.value]));

  it('sets the static hardening headers', () => {
    expect(headers['Strict-Transport-Security']).toBe('max-age=63072000; includeSubDomains');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Permissions-Policy']).toContain('camera=()');
    expect(headers['Permissions-Policy']).toContain('geolocation=()');
  });
});
