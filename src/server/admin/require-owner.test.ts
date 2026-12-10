import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireLiveUser = vi.fn();
// Like the real notFound(), it interrupts by throwing.
const notFound = vi.fn(() => {
  throw new Error('not found');
});
vi.mock('@/server/auth/require-user', () => ({ requireLiveUser }));
vi.mock('next/navigation', () => ({ notFound }));

const { requireOwner } = await import('./require-owner');

describe('requireOwner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    requireLiveUser.mockResolvedValue({ sub: 'owner-id' });
  });

  it('lets the owner in', async () => {
    vi.stubEnv('OWNER_USER_ID', 'owner-id');
    await expect(requireOwner()).resolves.toEqual({ sub: 'owner-id' });
  });

  it('answers 404 to anyone else', async () => {
    vi.stubEnv('OWNER_USER_ID', 'owner-id');
    requireLiveUser.mockResolvedValue({ sub: 'someone-else' });
    await expect(requireOwner()).rejects.toThrow('not found');
  });

  it('answers 404 to everyone while OWNER_USER_ID is unset', async () => {
    vi.stubEnv('OWNER_USER_ID', '');
    await expect(requireOwner()).rejects.toThrow('not found');
  });
});
