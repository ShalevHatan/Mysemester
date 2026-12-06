import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '../../../tests/fake-supabase';

const USER = '00000000-0000-0000-0000-00000000000a';
const db = fakeSupabase();
const revalidatePath = vi.fn();
const logEvent = vi.fn();

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/server/auth/require-user', () => ({ requireUser: vi.fn(async () => ({ sub: USER })) }));
vi.mock('@/server/log', () => ({ logEvent }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => db.client }));

const { createManualItem, updateManualItem, deleteManualItem } = await import('./manual-actions');

const COURSE = '00000000-0000-4000-8000-000000000001';
const REQUEST = '00000000-0000-4000-8000-000000000002';
const ITEM = '00000000-0000-4000-8000-000000000003';
const form = { kind: 'assignment', title: ' תרגיל 4 ', courseId: COURSE, date: '2026-12-10', time: '10:00' };
/** 10:00 in Jerusalem in December is 08:00 UTC. */
const fields = { p_course_id: COURSE, p_kind: 'assignment', p_title: 'תרגיל 4', p_due_at: '2026-12-10T08:00:00.000Z', p_due_has_time: true };

beforeEach(() => {
  db.reset();
  db.answer({ error: null });
  revalidatePath.mockClear();
  logEvent.mockClear();
});

describe('createManualItem', () => {
  it('creates the item through the RPC, with the request id, and refreshes the home', async () => {
    expect(await createManualItem(form, REQUEST)).toEqual({ ok: true });
    expect(db.args('rpc')).toEqual([['create_manual_item', { ...fields, p_client_request_id: REQUEST }]]);
    expect(revalidatePath.mock.calls).toEqual([['/']]);
  });

  it('passes a topic on only when there is one', async () => {
    await createManualItem({ ...form, topic: ' גבולות ' }, REQUEST);
    expect(db.args('rpc')[0][1]).toMatchObject({ p_topic: 'גבולות' });
  });

  it('answers with the form’s errors per field, without touching the database or the log', async () => {
    const result = await createManualItem({ ...form, title: ' ' }, REQUEST);
    expect(result).toMatchObject({ ok: false, errors: { title: expect.any(String) } });
    expect(db.touched()).toBe(false);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('refuses and logs a request id that is not a UUID', async () => {
    expect(await createManualItem(form, 'nope')).toEqual({ ok: false });
    expect(db.touched()).toBe(false);
    expect(logEvent).toHaveBeenCalledWith('home.manual', { userId: USER, status: 'error', code: 'create:request_id' });
  });

  it('reports a database error and refreshes nothing', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await createManualItem(form, REQUEST)).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('home.manual', { userId: USER, status: 'error', code: 'create:db' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('updateManualItem', () => {
  it('updates the item through the RPC', async () => {
    expect(await updateManualItem(ITEM, form)).toEqual({ ok: true });
    expect(db.args('rpc')).toEqual([['update_manual_item', { p_id: ITEM, ...fields }]]);
    expect(revalidatePath.mock.calls).toEqual([['/']]);
  });

  it('refuses and logs a bad id before it looks at the form', async () => {
    expect(await updateManualItem('nope', { ...form, title: ' ' })).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('home.manual', { userId: USER, status: 'error', code: 'update:id' });
    expect(db.touched()).toBe(false);
  });

  it('answers with the form’s errors per field', async () => {
    expect(await updateManualItem(ITEM, { ...form, date: 'מחר' })).toMatchObject({ ok: false, errors: { date: expect.any(String) } });
    expect(db.touched()).toBe(false);
  });

  it('reports a database error', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await updateManualItem(ITEM, form)).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('home.manual', { userId: USER, status: 'error', code: 'update:db' });
  });
});

describe('deleteManualItem', () => {
  it('deletes the item through the RPC', async () => {
    expect(await deleteManualItem(ITEM)).toEqual({ ok: true });
    expect(db.args('rpc')).toEqual([['delete_manual_item', { p_id: ITEM }]]);
    expect(revalidatePath.mock.calls).toEqual([['/']]);
  });

  it('refuses and logs a bad id', async () => {
    expect(await deleteManualItem('nope')).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('home.manual', { userId: USER, status: 'error', code: 'delete:id' });
    expect(db.touched()).toBe(false);
  });

  it('reports a database error', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await deleteManualItem(ITEM)).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('home.manual', { userId: USER, status: 'error', code: 'delete:db' });
  });
});
