import { beforeEach, describe, expect, it, vi } from 'vitest';

// Like the real redirect(), it interrupts by throwing.
const redirect = vi.fn((to: string) => {
  throw new Error(`redirect ${to}`);
});
const requireLiveUser = vi.fn();
const requireUser = vi.fn();
const deleteUserAccount = vi.fn();
const signOut = vi.fn(async () => ({ error: null }));

vi.mock('next/navigation', () => ({ redirect }));
vi.mock('@/server/auth/require-user', () => ({ requireLiveUser, requireUser }));
vi.mock('@/server/account/delete-user', () => ({ deleteUserAccount }));
vi.mock('@/server/log', () => ({ logEvent: vi.fn() }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => ({ auth: { signOut } }) }));

const { deleteAccount } = await import('./actions');

/** The form with the confirmation word typed. */
const confirmed = () => {
  const f = new FormData();
  f.set('confirm', 'מחק');
  return f;
};

describe('deleteAccount', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // A token that still verifies on its own: only the Auth server knows the session ended.
    requireUser.mockResolvedValue({ sub: 'u1' });
    deleteUserAccount.mockResolvedValue({ ok: true });
  });

  it('asks the Auth server whether the session is alive: a signed-out token deletes nothing', async () => {
    requireLiveUser.mockImplementation(async () => redirect('/login'));
    await expect(deleteAccount({ error: null }, confirmed())).rejects.toThrow('redirect /login');
    expect(deleteUserAccount).not.toHaveBeenCalled();
  });

  it('deletes the live user’s own account, signs out and lands on the login page', async () => {
    requireLiveUser.mockResolvedValue({ sub: 'u1' });
    await expect(deleteAccount({ error: null }, confirmed())).rejects.toThrow('redirect /login?deleted=1');
    expect(deleteUserAccount).toHaveBeenCalledWith('u1');
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
