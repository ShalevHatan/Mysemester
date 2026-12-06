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

const { setCourseMoodleUrl } = await import('./actions');

const COURSE = '00000000-0000-4000-8000-000000000001';
const LINK = 'https://moodle27.braude.ac.il/course/view.php?id=123';
const FAILED = 'לא הצלחנו לשמור. נסה שוב.';

beforeEach(() => {
  db.reset();
  db.answer({ data: [{ id: COURSE }], error: null });
  revalidatePath.mockClear();
  logEvent.mockClear();
});

describe('setCourseMoodleUrl', () => {
  it('saves a Moodle link and refreshes the course, the courses and the home', async () => {
    expect(await setCourseMoodleUrl(COURSE, ` ${LINK} `)).toEqual({ ok: true });
    expect(db.args('from')).toEqual([['courses']]);
    expect(db.args('update')).toEqual([[{ moodle_url: LINK }]]);
    expect(db.args('eq')).toEqual([['id', COURSE]]);
    expect(revalidatePath.mock.calls).toEqual([[`/courses/${COURSE}`], ['/courses'], ['/']]);
  });

  it('clears the link with an empty value', async () => {
    expect(await setCourseMoodleUrl(COURSE, '  ')).toEqual({ ok: true });
    expect(db.args('update')).toEqual([[{ moodle_url: null }]]);
  });

  it('says so when the link is not to Braude’s Moodle, without touching the database', async () => {
    expect(await setCourseMoodleUrl(COURSE, 'https://example.com/course')).toEqual({
      ok: false,
      error: 'זה לא קישור ל־Moodle של בראודה. העתק את הכתובת מדף הקורס במודל.',
    });
    expect(db.touched()).toBe(false);
  });

  it('refuses a course id that is not a UUID with the save message', async () => {
    expect(await setCourseMoodleUrl('nope', LINK)).toEqual({ ok: false, error: FAILED });
    expect(db.touched()).toBe(false);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('reports a failure when no course changed (not the student’s, or gone)', async () => {
    db.answer({ data: [], error: null });
    expect(await setCourseMoodleUrl(COURSE, LINK)).toEqual({ ok: false, error: FAILED });
    expect(logEvent).toHaveBeenCalledWith('course.link', { userId: USER, status: 'error', code: 'not_found' });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('reports a database error and logs its code', async () => {
    db.answer({ data: null, error: { code: '23514' } });
    expect(await setCourseMoodleUrl(COURSE, LINK)).toEqual({ ok: false, error: FAILED });
    expect(logEvent).toHaveBeenCalledWith('course.link', { userId: USER, status: 'error', code: '23514' });
  });
});
