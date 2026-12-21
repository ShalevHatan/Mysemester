/** The NEXT_PUBLIC_ settings, checked. Nothing here is secret: all of it reaches the browser. */
export type PublicEnv = {
  supabaseUrl: string;
  supabasePublishableKey: string;
  siteUrl: string;
  enablePasswordLogin: boolean;
  /** Cloudflare Turnstile site key for the demo's CAPTCHA, or null when the CAPTCHA is off. */
  turnstileSiteKey: string | null;
};

/** Lists variable names only. Values are never included in the message. */
export class EnvError extends Error {
  readonly missing: string[];
  readonly invalid: string[];

  constructor(missing: string[], invalid: string[] = []) {
    const parts: string[] = [];
    if (missing.length) parts.push(`Missing environment variables: ${missing.join(', ')}`);
    if (invalid.length) parts.push(`Invalid environment variables: ${invalid.join(', ')}`);
    super(parts.join('. '));
    this.name = 'EnvError';
    this.missing = missing;
    this.invalid = invalid;
  }
}

/** The URL's origin (no path, no trailing slash, default port dropped), or null if it is not http(s). */
function httpOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

// What a Turnstile site key looks like (e.g. 0x4AAAA...). It is written into the page.
const TURNSTILE_KEY = /^[0-9A-Za-z_-]{10,100}$/;
const HOSTNAME = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;

/** Checks the public variables and throws one EnvError that names every missing or invalid one. */
export function parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv {
  const urlKey = 'NEXT_PUBLIC_SUPABASE_URL';
  const keyKey = 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY';
  const siteKey = 'NEXT_PUBLIC_SITE_URL';
  const branchKey = 'NEXT_PUBLIC_VERCEL_BRANCH_URL';

  // A Vercel preview deployment is its own site: the OAuth round trip must come back to the
  // branch URL (a bare host that Vercel sets), not to the production URL.
  const branchHost = raw.NEXT_PUBLIC_VERCEL_ENV === 'preview' ? raw[branchKey] : undefined;
  const siteName = branchHost ? branchKey : siteKey;
  const siteOrigin = branchHost
    ? HOSTNAME.test(branchHost) ? httpOrigin(`https://${branchHost}`) : null
    : raw[siteKey] ? httpOrigin(raw[siteKey]) : null;

  const missing = [urlKey, keyKey, ...(branchHost ? [] : [siteKey])].filter((name) => !raw[name]);
  const invalid: string[] = [];
  if (raw[urlKey] && !httpOrigin(raw[urlKey])) invalid.push(urlKey);
  if (raw[siteName] && !siteOrigin) invalid.push(siteName);
  const turnstileKey = 'NEXT_PUBLIC_TURNSTILE_SITE_KEY';
  const turnstile = raw[turnstileKey]?.trim() || null;
  if (turnstile && !TURNSTILE_KEY.test(turnstile)) invalid.push(turnstileKey);
  if (missing.length || invalid.length) throw new EnvError(missing, invalid);

  return {
    supabaseUrl: raw[urlKey]!,
    supabasePublishableKey: raw[keyKey]!,
    // Normalized: `${siteUrl}/auth/callback` must not get a double slash or a stray path.
    siteUrl: siteOrigin!,
    enablePasswordLogin: raw.NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN === 'true',
    turnstileSiteKey: turnstile,
  };
}

/** The public settings of this process, checked. */
function readPublicEnv(): PublicEnv {
  // Next inlines NEXT_PUBLIC_* at build time only for literal `process.env.NAME` reads,
  // so each key is spelled out here instead of passing process.env wholesale.
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN: process.env.NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
    NEXT_PUBLIC_VERCEL_BRANCH_URL: process.env.NEXT_PUBLIC_VERCEL_BRANCH_URL,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  });
}

// Parsed on first property access, so importing this module (e.g. in unit tests)
// does not throw when the variables are absent.
let cached: PublicEnv | undefined;
const field = <K extends keyof PublicEnv>(key: K): PublicEnv[K] => (cached ??= readPublicEnv())[key];

/** The checked settings; reading a field is what triggers the check. */
export const publicEnv: PublicEnv = {
  get supabaseUrl() { return field('supabaseUrl'); },
  get supabasePublishableKey() { return field('supabasePublishableKey'); },
  get siteUrl() { return field('siteUrl'); },
  get enablePasswordLogin() { return field('enablePasswordLogin'); },
  get turnstileSiteKey() { return field('turnstileSiteKey'); },
};
