import { describe, it, expect } from 'vitest';
import { parsePublicEnv, EnvError } from './env';

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
  NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
};

describe('parsePublicEnv', () => {
  it('parses a complete environment', () => {
    expect(parsePublicEnv(valid)).toEqual({
      supabaseUrl: 'http://127.0.0.1:54321',
      supabasePublishableKey: 'sb_publishable_x',
      siteUrl: 'http://localhost:3000',
      enablePasswordLogin: false,
      turnstileSiteKey: null,
    });
  });
  it('enables password login only for the exact string "true"', () => {
    expect(parsePublicEnv({ ...valid, NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN: 'true' }).enablePasswordLogin).toBe(true);
    expect(parsePublicEnv({ ...valid, NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN: '1' }).enablePasswordLogin).toBe(false);
  });
  it('lists every missing variable by name and never echoes values', () => {
    const run = () => parsePublicEnv({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'secret-looking-value' });
    expect(run).toThrow(EnvError);
    try { run(); } catch (e) {
      expect((e as EnvError).missing).toEqual(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SITE_URL']);
      expect((e as Error).message).not.toContain('secret-looking-value');
    }
  });
  it('rejects a site URL that is not http(s)', () => {
    expect(() => parsePublicEnv({ ...valid, NEXT_PUBLIC_SITE_URL: 'javascript:alert(1)' })).toThrow(EnvError);
  });
  it('normalizes the site URL to its origin (a trailing slash or a path would break the OAuth redirect)', () => {
    expect(parsePublicEnv({ ...valid, NEXT_PUBLIC_SITE_URL: 'https://app.example/' }).siteUrl).toBe('https://app.example');
    expect(parsePublicEnv({ ...valid, NEXT_PUBLIC_SITE_URL: 'https://App.Example:443/some/path?x=1' }).siteUrl).toBe('https://app.example');
  });
  it('reports an unparsable URL as invalid, by name', () => {
    try {
      parsePublicEnv({ ...valid, NEXT_PUBLIC_SITE_URL: 'not a url', NEXT_PUBLIC_SUPABASE_URL: 'ftp://x' });
      expect.unreachable();
    } catch (e) {
      expect((e as EnvError).invalid).toEqual(['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SITE_URL']);
    }
  });
  describe('on a Vercel preview deployment', () => {
    const preview = { NEXT_PUBLIC_VERCEL_ENV: 'preview', NEXT_PUBLIC_VERCEL_BRANCH_URL: 'app-git-branch-team.vercel.app' };
    it('uses the branch URL, so the OAuth round trip does not land on production', () => {
      expect(parsePublicEnv({ ...valid, ...preview }).siteUrl).toBe('https://app-git-branch-team.vercel.app');
    });
    it('does not need NEXT_PUBLIC_SITE_URL', () => {
      expect(parsePublicEnv({ ...valid, ...preview, NEXT_PUBLIC_SITE_URL: undefined }).siteUrl).toBe('https://app-git-branch-team.vercel.app');
    });
    it('rejects a branch URL that is not a bare host', () => {
      const run = () => parsePublicEnv({ ...valid, ...preview, NEXT_PUBLIC_VERCEL_BRANCH_URL: 'evil.example/x@y' });
      expect(run).toThrow(EnvError);
    });
  });
  it('ignores the branch URL in production', () => {
    expect(parsePublicEnv({ ...valid, NEXT_PUBLIC_VERCEL_ENV: 'production', NEXT_PUBLIC_VERCEL_BRANCH_URL: 'x.vercel.app' }).siteUrl).toBe('http://localhost:3000');
  });

  it('reads the Turnstile site key when it is set, and has none otherwise', () => {
    expect(parsePublicEnv(valid).turnstileSiteKey).toBeNull();
    expect(parsePublicEnv({ ...valid, NEXT_PUBLIC_TURNSTILE_SITE_KEY: '' }).turnstileSiteKey).toBeNull();
    expect(parsePublicEnv({ ...valid, NEXT_PUBLIC_TURNSTILE_SITE_KEY: ' 0x4AAAAAAAabcDEF_123-xyz ' }).turnstileSiteKey).toBe('0x4AAAAAAAabcDEF_123-xyz');
  });

  it('rejects a Turnstile site key that could not be one (it is written into the page)', () => {
    for (const bad of ['"><script>', 'has space', 'x'.repeat(200)]) {
      expect(() => parsePublicEnv({ ...valid, NEXT_PUBLIC_TURNSTILE_SITE_KEY: bad })).toThrow(/NEXT_PUBLIC_TURNSTILE_SITE_KEY/);
    }
  });
});
