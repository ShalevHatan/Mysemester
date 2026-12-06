import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase } from '../../../../tests/fake-supabase';

const USER = '00000000-0000-0000-0000-00000000000a';
const db = fakeSupabase();
const revalidatePath = vi.fn();
const logEvent = vi.fn();

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/server/auth/require-user', () => ({ requireUser: vi.fn(async () => ({ sub: USER })) }));
vi.mock('@/server/log', () => ({ logEvent }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient: async () => db.client }));

const { addNote, updateNote, deleteNote } = await import('./note-actions');

const COURSE = '00000000-0000-4000-8000-000000000001';
const REQUEST = '00000000-0000-4000-8000-000000000002';
const NOTE = '00000000-0000-4000-8000-000000000003';
const FAILED = 'לא הצלחנו לשמור. ההערה נשארה, נסה שוב.';

beforeEach(() => {
  db.reset();
  revalidatePath.mockClear();
  logEvent.mockClear();
});

describe('addNote', () => {
  it('saves the trimmed note and refreshes the course and the activity page', async () => {
    db.answer({ error: null });
    expect(await addNote(COURSE, '  לחזור על פרק 3 ', REQUEST)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['notes']]);
    expect(db.args('insert')).toEqual([[{ course_id: COURSE, body: 'לחזור על פרק 3', client_request_id: REQUEST }]]);
    expect(revalidatePath.mock.calls).toEqual([[`/courses/${COURSE}`], ['/activity']]);
  });

  it.each(['', '   ', 'x'.repeat(5001)])('says the note is empty for a blank or too long one, without touching the database', async (body) => {
    expect(await addNote(COURSE, body, REQUEST)).toEqual({ ok: false, error: 'ההערה ריקה.' });
    expect(db.touched()).toBe(false);
  });

  it('refuses an id that is not a UUID with the save message', async () => {
    expect(await addNote('nope', 'הערה', REQUEST)).toEqual({ ok: false, error: FAILED });
    expect(await addNote(COURSE, 'הערה', 'nope')).toEqual({ ok: false, error: FAILED });
    expect(db.touched()).toBe(false);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('counts a repeated request as saved', async () => {
    db.answer({ error: { code: '23505' } });
    expect(await addNote(COURSE, 'הערה', REQUEST)).toEqual({ ok: true });
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('reports a database error, logs its code and refreshes nothing', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await addNote(COURSE, 'הערה', REQUEST)).toEqual({ ok: false, error: FAILED });
    expect(logEvent).toHaveBeenCalledWith('note.write', { userId: USER, status: 'error', code: '42501' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('updateNote', () => {
  it('saves the new text of the note', async () => {
    db.answer({ data: [{ id: NOTE }], error: null });
    expect(await updateNote(NOTE, COURSE, ' חדש ')).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ body: 'חדש' }]]);
    expect(db.args('eq')).toEqual([['id', NOTE]]);
    expect(revalidatePath.mock.calls).toEqual([[`/courses/${COURSE}`], ['/activity']]);
  });

  it('says the note is empty before it looks at the ids', async () => {
    expect(await updateNote('nope', COURSE, ' ')).toEqual({ ok: false, error: 'ההערה ריקה.' });
  });

  it('reports a failure when no note changed (not the student’s, or gone)', async () => {
    db.answer({ data: [], error: null });
    expect(await updateNote(NOTE, COURSE, 'חדש')).toEqual({ ok: false, error: FAILED });
    expect(logEvent).toHaveBeenCalledWith('note.write', { userId: USER, status: 'error', code: 'not_found' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe('deleteNote', () => {
  it('deletes the note', async () => {
    db.answer({ error: null });
    expect(await deleteNote(NOTE, COURSE)).toEqual({ ok: true });
    expect(db.args('delete')).toHaveLength(1);
    expect(db.args('eq')).toEqual([['id', NOTE]]);
  });

  it('refuses an id that is not a UUID with the save message', async () => {
    expect(await deleteNote('nope', COURSE)).toEqual({ ok: false, error: FAILED });
    expect(db.touched()).toBe(false);
  });

  it('has its own message for a failed delete', async () => {
    db.answer({ error: { code: '42501' } });
    expect(await deleteNote(NOTE, COURSE)).toEqual({ ok: false, error: 'לא הצלחנו למחוק. נסה שוב.' });
    expect(logEvent).toHaveBeenCalledWith('note.write', { userId: USER, status: 'error', code: '42501' });
  });
});
