import { beforeEach, describe, expect, it, vi } from 'vitest';

const connection = vi.fn<() => Promise<void>>();
const getClaims = vi.fn();
const createSupabaseServerClient = vi.fn(async () => ({ auth: { getClaims } }));
// Like the real redirect(), it interrupts by throwing.
const redirect = vi.fn((path: string) => {
  throw new Error(`redirect to ${path}`);
});
vi.mock('next/server', () => ({ connection }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient }));
vi.mock('next/navigation', () => ({ redirect }));

const { requireUser } = await import('./require-user');

describe('requireUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getClaims.mockResolvedValue({ data: { claims: { sub: 'user-1' } } });
  });

  it('does not read the session until a request has arrived', async () => {
    // While Next prepares a page ahead of a request, connection() never resolves.
    connection.mockReturnValue(new Promise<void>(() => {}));
    void requireUser();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(connection).toHaveBeenCalledTimes(1);
    expect(createSupabaseServerClient).not.toHaveBeenCalled();
    expect(getClaims).not.toHaveBeenCalled();
  });

  it('returns the claims once the request has arrived', async () => {
    connection.mockResolvedValue();
    await expect(requireUser()).resolves.toEqual({ sub: 'user-1' });
    expect(redirect).not.toHaveBeenCalled();
  });

  it('redirects to the login page when there is no session', async () => {
    connection.mockResolvedValue();
    getClaims.mockResolvedValue({ data: null });
    await expect(requireUser()).rejects.toThrow('redirect to /login');
  });
});
