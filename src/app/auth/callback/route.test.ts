import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const logEvent = vi.fn();
const exchangeCodeForSession = vi.fn();
vi.mock('@/server/log', () => ({ logEvent }));
vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { exchangeCodeForSession } }),
}));
vi.mock('@/lib/env', () => ({ publicEnv: { siteUrl: 'https://app.example' } }));

const { GET } = await import('./route');
/** Calls the route with a query string. */
const call = (qs: string) => GET(new NextRequest(`https://app.example/auth/callback?${qs}`));

describe('GET /auth/callback', () => {
  beforeEach(() => {
    logEvent.mockClear();
    exchangeCodeForSession.mockReset();
  });

  it('logs a cancelled sign-in by code only', async () => {
    const res = await call('error=access_denied&error_description=someone%40example.com');
    expect(res.headers.get('location')).toBe('https://app.example/login?error=access_denied');
    expect(logEvent).toHaveBeenCalledWith('auth.callback', { status: 'error', code: 'access_denied' });
  });

  it('logs a failed exchange with the auth error code, never the message or the email', async () => {
    exchangeCodeForSession.mockResolvedValue({ error: { code: 'flow_state_not_found', message: 'for someone@example.com' } });
    const res = await call('code=abc');
    expect(res.headers.get('location')).toBe('https://app.example/login?error=exchange_failed');
    expect(logEvent).toHaveBeenCalledWith('auth.callback', { status: 'error', code: 'flow_state_not_found' });
    expect(JSON.stringify(logEvent.mock.calls)).not.toContain('example.com');
  });

  it('does not log a successful sign-in, and redirects only within the site', async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const res = await call('code=abc&next=//evil.example');
    expect(res.headers.get('location')).toBe('https://app.example/');
    expect(logEvent).not.toHaveBeenCalled();
  });
});
