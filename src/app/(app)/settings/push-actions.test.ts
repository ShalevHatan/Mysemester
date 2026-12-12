import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '../../../../tests/fake-supabase';

const USER = '00000000-0000-0000-0000-00000000000a';
const db = fakeSupabase();
const revalidatePath = vi.fn();
const logEvent = vi.fn();
const requireUser = vi.fn(async (): Promise<{ sub: string; is_anonymous?: boolean }> => ({ sub: USER }));

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/server/auth/require-user', () => ({ requireUser }));
vi.mock('@/server/log', () => ({ logEvent }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => db.client }));

const { saveSubscription, deleteSubscription, isMySubscription } = await import('./push-actions');

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc123';
const sub = { endpoint: ENDPOINT, keys: { p256dh: 'BKey_-123', auth: 'auth_-456' } };
const REFRESHED = [['/settings/notifications']];

beforeEach(() => {
  db.reset();
  db.answer({ error: null });
  revalidatePath.mockClear();
  logEvent.mockClear();
  requireUser.mockClear();
});

describe('saveSubscription', () => {
  it('saves this device’s subscription and refreshes the notifications page', async () => {
    expect(await saveSubscription(sub)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['push_subscriptions']]);
    expect(db.args('insert')).toEqual([[{ endpoint: ENDPOINT, p256dh: 'BKey_-123', auth: 'auth_-456' }]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('never saves one for a demo account', async () => {
    requireUser.mockResolvedValueOnce({ sub: USER, is_anonymous: true });
    expect(await saveSubscription(sub)).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it.each([
    { ...sub, endpoint: 'https://example.com/push' },
    { ...sub, endpoint: 'http://fcm.googleapis.com/fcm/send/abc123' },
    { ...sub, keys: { p256dh: 'not base64!', auth: 'auth_-456' } },
    { ...sub, keys: { p256dh: 'BKey_-123', auth: 42 } },
    { endpoint: ENDPOINT },
    null,
  ])('refuses the subscription %o without touching the database', async (bad) => {
    expect(await saveSubscription(bad as never)).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('counts the same device subscribing again as saved', async () => {
    db.answer({ error: { code: '23505' } });
    expect(await saveSubscription(sub)).toEqual({ ok: true });
    expect(logEvent).not.toHaveBeenCalled();
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('reports a database error, logs its code and refreshes nothing', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await saveSubscription(sub)).toEqual({ ok: false });
    expect(logEvent.mock.calls).toEqual([['push.subscribe', { userId: USER, status: 'error', code: '42501' }]]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('deleteSubscription', () => {
  it('removes this device’s subscription', async () => {
    expect(await deleteSubscription(ENDPOINT)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['push_subscriptions']]);
    expect(db.args('eq')).toEqual([['endpoint', ENDPOINT]]);
    expect(revalidatePath.mock.calls).toEqual(REFRESHED);
  });

  it('lets a demo account remove one', async () => {
    requireUser.mockResolvedValueOnce({ sub: USER, is_anonymous: true });
    expect(await deleteSubscription(ENDPOINT)).toEqual({ ok: true });
  });

  it('refuses an address that is not a push service', async () => {
    expect(await deleteSubscription('https://example.com/push')).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
  });

  it('reports a database error', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await deleteSubscription(ENDPOINT)).toEqual({ ok: false });
    expect(logEvent.mock.calls).toEqual([['push.unsubscribe', { userId: USER, status: 'error', code: '42501' }]]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

// On a shared browser the subscription may be the previous user's; RLS shows only the user's own rows.
describe('isMySubscription', () => {
  it('is true only when the user can see that endpoint among their own subscriptions', async () => {
    db.answer({ data: { id: 's1' }, error: null });
    expect(await isMySubscription(ENDPOINT)).toBe(true);
    expect(db.args('eq')).toEqual([['endpoint', ENDPOINT]]);
    db.answer({ data: null, error: null });
    expect(await isMySubscription(ENDPOINT)).toBe(false);
  });

  it('never asks about an address outside the push services', async () => {
    expect(await isMySubscription('https://example.com/push')).toBe(false);
    expect(db.touched()).toBe(false);
  });
});
