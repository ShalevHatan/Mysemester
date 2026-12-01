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
});
