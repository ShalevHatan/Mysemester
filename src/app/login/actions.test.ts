import { beforeEach, describe, expect, it, vi } from 'vitest';

const logEvent = vi.fn();
const signIn = vi.fn();
vi.mock('@/server/log', () => ({ logEvent }));
vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ auth: { signInWithPassword: signIn } }),
}));
vi.mock('@/lib/env', () => ({ publicEnv: { siteUrl: 'https://app.example', enablePasswordLogin: true } }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));

const { signInWithPassword } = await import('./actions');

/** The sign-in form, filled. */
function form(email: string, password: string): FormData {
  const data = new FormData();
  data.set('email', email);
  data.set('password', password);
  return data;
}

describe('signInWithPassword', () => {
  beforeEach(() => logEvent.mockClear());

  it('logs a failed sign-in with the code only, never the email or the password', async () => {
    signIn.mockResolvedValue({ error: { code: 'invalid_credentials', message: 'Invalid login for someone@example.com' } });
    const state = await signInWithPassword({ error: null }, form('someone@example.com', 'hunter2'));
    expect(state).toEqual({ error: 'invalid_credentials' });
    expect(logEvent).toHaveBeenCalledWith('auth.password', { status: 'error', code: 'invalid_credentials' });
    const logged = JSON.stringify(logEvent.mock.calls);
    expect(logged).not.toContain('someone');
    expect(logged).not.toContain('hunter2');
  });

  it('does not log a successful sign-in', async () => {
    signIn.mockResolvedValue({ error: null });
    await signInWithPassword({ error: null }, form('someone@example.com', 'hunter2'));
    expect(logEvent).not.toHaveBeenCalled();
  });
});
