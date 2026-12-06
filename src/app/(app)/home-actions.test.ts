import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '../../../tests/fake-supabase';

// markSeen, setItemTarget and deleteSheet. setAssignmentStatus and addSheet have their own files.

const USER = '00000000-0000-0000-0000-00000000000a';
const db = fakeSupabase();
const revalidatePath = vi.fn();
const logEvent = vi.fn();

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/server/auth/require-user', () => ({ requireUser: vi.fn(async () => ({ sub: USER })) }));
vi.mock('@/server/log', () => ({ logEvent }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => db.client }));

const { markSeen, setItemTarget } = await import('./actions');
const { deleteSheet } = await import('./practice-actions');

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';

beforeEach(() => {
  db.reset();
  revalidatePath.mockClear();
  logEvent.mockClear();
});

describe('markSeen', () => {
  it('stamps the items as seen and refreshes nothing', async () => {
    db.answer({ error: null });
    expect(await markSeen([A, B])).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['assignments']]);
    expect(db.args('update')).toEqual([[{ seen_at: expect.any(String) }]]);
    expect(db.args('in')).toEqual([['id', [A, B]]]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each([[[]], [[A, 'nope']], ['not a list'], [Array.from({ length: 201 }, () => A)]])('refuses a bad list without touching the database', async (ids) => {
    expect(await markSeen(ids as never)).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
  });

  it('reports a database error', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await markSeen([A])).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('home.seen', { userId: USER, status: 'error', code: 'db' });
  });
});

describe('setItemTarget', () => {
  it('saves the target day and refreshes every page', async () => {
    db.answer({ data: [{ id: A }], error: null });
    expect(await setItemTarget(A, '2026-12-10')).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ target_date: '2026-12-10' }]]);
    expect(db.args('eq')).toEqual([['id', A]]);
    expect(revalidatePath.mock.calls).toEqual([['/', 'layout']]);
  });

  it('clears the target with null', async () => {
    db.answer({ data: [{ id: A }], error: null });
    expect(await setItemTarget(A, null)).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ target_date: null }]]);
  });

  it.each([['nope', '2026-12-10'], [A, '10.12.2026'], [A, ''], [A, 20261210]])('refuses the id %o with the day %o', async (id, day) => {
    expect(await setItemTarget(id, day as never)).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
  });

  it('reports a failure when no item changed (not the student’s, or gone)', async () => {
    db.answer({ data: [], error: null });
    expect(await setItemTarget(A, '2026-12-10')).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('home.target', { userId: USER, status: 'error', code: 'not_found' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('reports a database error', async () => {
    db.answer({ data: null, error: { code: '42501' } });
    expect(await setItemTarget(A, '2026-12-10')).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('home.target', { userId: USER, status: 'error', code: 'db' });
  });
});

describe('deleteSheet', () => {
  it('deletes the sheet and refreshes the home', async () => {
    db.answer({ error: null });
    expect(await deleteSheet(A)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['practice_sheets']]);
    expect(db.args('eq')).toEqual([['id', A]]);
    expect(revalidatePath.mock.calls).toEqual([['/']]);
  });

  it('refuses an id that is not a UUID', async () => {
    expect(await deleteSheet('nope')).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
  });

  it('reports a database error', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await deleteSheet(A)).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('home.sheet', { userId: USER, status: 'error', code: 'delete' });
  });
});
