import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireOwner = vi.fn();
const rpc = vi.fn();
vi.mock('server-only', () => ({}));
vi.mock('@/server/admin/require-owner', () => ({ requireOwner }));
vi.mock('@/server/supabase/admin', () => ({ createAdminClient: () => ({ rpc }) }));

const { loadAdminStats, loadAdminUsers } = await import('./stats');

// The loaders read every account with the service key, so they must not rely on the page alone.
describe('admin loaders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ data: [], error: null });
  });

  it('never reach the database for anyone but the owner', async () => {
    requireOwner.mockRejectedValue(new Error('not found'));
    await expect(loadAdminUsers()).rejects.toThrow('not found');
    await expect(loadAdminStats()).rejects.toThrow('not found');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('read for the owner', async () => {
    requireOwner.mockResolvedValue({ sub: 'owner-id' });
    await expect(loadAdminUsers()).resolves.toEqual([]);
    expect(rpc).toHaveBeenCalledWith('admin_users');
  });

  it('keep the database message out of the error', async () => {
    requireOwner.mockResolvedValue({ sub: 'owner-id' });
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied for user someone@example.test' } });
    await expect(loadAdminUsers()).rejects.toThrow('admin_users failed: 42501');
    await expect(loadAdminUsers()).rejects.not.toThrow(/example\.test/);
  });
});
