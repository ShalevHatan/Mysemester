import { beforeEach, describe, expect, it, vi } from 'vitest';

const signOut = vi.fn();
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { signOut } }) }));
vi.mock('@/lib/env', () => ({ publicEnv: { siteUrl: 'https://app.example' } }));

const { POST } = await import('./route');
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
    expect(res.headers.get('location')).toBe('https://app.example/login');
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
