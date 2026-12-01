export type PublicEnv = {
  supabaseUrl: string;
  supabasePublishableKey: string;
  siteUrl: string;
  enablePasswordLogin: boolean;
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

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export function parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv {
  const urlKey = 'NEXT_PUBLIC_SUPABASE_URL';
  const keyKey = 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY';
  const siteKey = 'NEXT_PUBLIC_SITE_URL';

  const missing = [urlKey, keyKey, siteKey].filter((name) => !raw[name]);
  const invalid = [urlKey, siteKey].filter((name) => raw[name] && !isHttpUrl(raw[name]));
  if (missing.length || invalid.length) throw new EnvError(missing, invalid);

  return {
    supabaseUrl: raw[urlKey]!,
    supabasePublishableKey: raw[keyKey]!,
    siteUrl: raw[siteKey]!,
    enablePasswordLogin: raw.NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN === 'true',
  };
}

function readPublicEnv(): PublicEnv {
  // Next inlines NEXT_PUBLIC_* at build time only for literal `process.env.NAME` reads,
  // so each key is spelled out here instead of passing process.env wholesale.
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN: process.env.NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN,
  });
}

// Parsed on first property access, so importing this module (e.g. in unit tests)
// does not throw when the variables are absent.
let cached: PublicEnv | undefined;
const field = <K extends keyof PublicEnv>(key: K): PublicEnv[K] => (cached ??= readPublicEnv())[key];

export const publicEnv: PublicEnv = {
  get supabaseUrl() { return field('supabaseUrl'); },
  get supabasePublishableKey() { return field('supabasePublishableKey'); },
  get siteUrl() { return field('siteUrl'); },
  get enablePasswordLogin() { return field('enablePasswordLogin'); },
};
