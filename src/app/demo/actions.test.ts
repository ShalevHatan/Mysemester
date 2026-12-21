import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = { turnstileSiteKey: null as string | null };
const signInAnonymously = vi.fn();
const getClaims = vi.fn();
const seedDemo = vi.fn();
const demoIsFull = vi.fn();
const logEvent = vi.fn();
class Redirect extends Error {
  constructor(readonly to: string) {
    super(to);
  }
}
vi.mock('@/lib/env', () => ({ publicEnv: env }));
vi.mock('@/server/log', () => ({ logEvent }));
vi.mock('@/server/demo/seed-demo', () => ({ seedDemo, demoIsFull }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { signInAnonymously, getClaims } }) }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));

const { startDemo } = await import('./actions');

/** The demo form, with a Turnstile token when one is given. */
function form(token?: string): FormData {
  const data = new FormData();
  if (token !== undefined) data.set('cf-turnstile-response', token);
  return data;
}
/** Runs the action; a redirect comes back as the path it led to. */
const run = (data: FormData) => startDemo(data).catch((e: unknown) => (e instanceof Redirect ? e.to : Promise.reject(e)));

describe('startDemo', () => {
  beforeEach(() => {
    env.turnstileSiteKey = null;
    signInAnonymously.mockReset().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    seedDemo.mockReset().mockResolvedValue({ ok: true });
    demoIsFull.mockReset().mockResolvedValue(false);
    logEvent.mockClear();
    getClaims.mockReset().mockResolvedValue({ data: null, error: null });
  });

  it('a signed-in visitor goes home, and no demo account replaces their session', async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: 'real-user' } }, error: null });
    expect(await run(form())).toBe('/');
    expect(signInAnonymously).not.toHaveBeenCalled();
    expect(seedDemo).not.toHaveBeenCalled();
  });

  it('without a configured CAPTCHA it opens the demo and sends no token', async () => {
    expect(await run(form())).toBe('/');
    expect(signInAnonymously).toHaveBeenCalledWith(undefined);
    expect(seedDemo).toHaveBeenCalledWith('u1');
  });

  it('with a CAPTCHA configured, a form without a token is refused before any account is made', async () => {
    env.turnstileSiteKey = 'site-key';
    for (const data of [form(), form(''), form('   ')]) expect(await run(data)).toBe('/demo?error=captcha');
    expect(signInAnonymously).not.toHaveBeenCalled();
    expect(seedDemo).not.toHaveBeenCalled();
  });

  it('with a CAPTCHA configured, the token goes to the Auth server, which verifies it', async () => {
    env.turnstileSiteKey = 'site-key';
    expect(await run(form('token-from-widget'))).toBe('/');
    expect(signInAnonymously).toHaveBeenCalledWith({ options: { captchaToken: 'token-from-widget' } });
  });

  it('a token the Auth server rejects is reported as a CAPTCHA failure, and nothing is seeded', async () => {
    env.turnstileSiteKey = 'site-key';
    signInAnonymously.mockResolvedValue({ data: { user: null }, error: { code: 'captcha_failed' } });
    expect(await run(form('bad'))).toBe('/demo?error=captcha');
    expect(seedDemo).not.toHaveBeenCalled();
    expect(logEvent).toHaveBeenCalledWith('demo.start', { status: 'error', code: 'captcha_failed' });
  });

  it('any other sign-in failure keeps the general message', async () => {
    signInAnonymously.mockResolvedValue({ data: { user: null }, error: { code: 'over_request_rate_limit' } });
    expect(await run(form())).toBe('/demo?error=1');
  });

  it('when the database refused the account because the 5 places are taken, the visitor is told the demo is full', async () => {
    signInAnonymously.mockResolvedValue({ data: { user: null }, error: { code: 'unexpected_failure' } });
    demoIsFull.mockResolvedValue(true);
    expect(await run(form())).toBe('/demo?error=full');
    expect(seedDemo).not.toHaveBeenCalled();
    expect(logEvent).toHaveBeenCalledWith('demo.start', { status: 'error', code: 'full' });
  });
});
