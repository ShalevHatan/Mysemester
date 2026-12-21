import { beforeEach, describe, expect, it, vi } from 'vitest';

const signOut = vi.fn();
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { signOut } }) }));
vi.mock('@/lib/env', () => ({ publicEnv: { siteUrl: 'https://app.example' } }));

const { POST } = await import('./route');
/** Posts to the route with the given headers. */
const post = (headers: Record<string, string>) => POST(new Request('https://app.example/auth/signout', { method: 'POST', headers }));

describe('POST /auth/signout', () => {
  beforeEach(() => signOut.mockReset());

  it('refuses a foreign Origin with 403 and leaves the session alone', async () => {
    const res = await post({ origin: 'https://evil.example', host: 'app.example' });
    expect(res.status).toBe(403);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('signs out a same-origin request and redirects to /login', async () => {
    const res = await post({ origin: 'https://app.example', host: 'app.example' });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('https://app.example/login?signed_out=1');
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('with scope=global ends every session of the account', async () => {
    signOut.mockResolvedValue({ error: null });
    const body = new URLSearchParams({ scope: 'global' });
    const res = await POST(
      new Request('https://app.example/auth/signout', { method: 'POST', headers: { origin: 'https://app.example', host: 'app.example' }, body }),
    );
    expect(signOut.mock.calls).toEqual([[{ scope: 'global' }]]);
    expect(res.headers.get('location')).toBe('https://app.example/login?signed_out=1');
  });

  it('when ending every session fails, still signs this device out and says something went wrong', async () => {
    signOut.mockResolvedValueOnce({ error: new Error('network') }).mockResolvedValueOnce({ error: null });
    const body = new URLSearchParams({ scope: 'global' });
    const res = await POST(
      new Request('https://app.example/auth/signout', { method: 'POST', headers: { origin: 'https://app.example', host: 'app.example' }, body }),
    );
    expect(signOut.mock.calls).toEqual([[{ scope: 'global' }], [{ scope: 'local' }]]);
    expect(res.headers.get('location')).toBe('https://app.example/login?error=unknown');
  });
});
