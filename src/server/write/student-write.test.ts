import { beforeEach, describe, expect, it, vi } from 'vitest';

const USER = '00000000-0000-0000-0000-00000000000a';
/** What happened, in order: the test's own record of the envelope's steps. */
const steps: string[] = [];
const client = { name: 'the student’s client' };

const requireUser = vi.fn(async (): Promise<{ sub: string; is_anonymous?: boolean }> => {
  steps.push('user');
  return { sub: USER };
});
const createSupabaseServerClient = vi.fn(async () => {
  steps.push('client');
  return client;
});
const logEvent = vi.fn();

vi.mock('@/server/auth/require-user', () => ({ requireUser }));
vi.mock('@/server/supabase/server', () => ({ createSupabaseServerClient }));
vi.mock('@/server/log', () => ({ logEvent }));

const { failure, refuse, saved, studentWrite } = await import('./student-write');

beforeEach(() => {
  steps.length = 0;
  requireUser.mockClear();
  createSupabaseServerClient.mockClear();
  logEvent.mockClear();
});

/** A write whose every step is recorded. */
const spec = (over: { input?: () => unknown; write?: () => Promise<unknown> } = {}) => ({
  event: 'test.write',
  input: () => {
    steps.push('input');
    return over.input ? over.input() : { id: 'x' };
  },
  write: vi.fn(async () => {
    steps.push('write');
    return (over.write ? over.write() : null) as Promise<string | null>;
  }),
  refresh: vi.fn(() => {
    steps.push('refresh');
  }),
});

describe('studentWrite: the order of a write', () => {
  it('checks the user, then the input, then writes, then refreshes', async () => {
    expect(await studentWrite(spec())).toEqual({ ok: true });
    expect(steps).toEqual(['user', 'input', 'client', 'write', 'refresh']);
  });

  it('reads nothing the browser sent for a visitor who is not signed in', async () => {
    requireUser.mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    const s = spec();
    await expect(studentWrite(s)).rejects.toThrow('NEXT_REDIRECT');
    expect(steps).toEqual([]);
    expect(s.write).not.toHaveBeenCalled();
  });

  it('hands the write the student’s own client, their id and the checked input', async () => {
    const s = spec({ input: () => ({ id: 'checked' }) });
    await studentWrite(s);
    expect(s.write).toHaveBeenCalledWith({ supabase: client, userId: USER }, { id: 'checked' });
    expect(s.refresh).toHaveBeenCalledWith({ id: 'checked' });
  });
});

describe('studentWrite: who is writing', () => {
  const who = () => {
    const input = vi.fn((user: { id: string; isDemo: boolean }) => user);
    return { event: 'test.write', input, write: async () => null };
  };

  it('tells the input check who the student is', async () => {
    const s = who();
    await studentWrite(s);
    expect(s.input).toHaveBeenCalledWith({ id: USER, isDemo: false });
  });

  it('tells it when the account is a demo (an anonymous sign-in)', async () => {
    requireUser.mockResolvedValueOnce({ sub: USER, is_anonymous: true });
    const s = who();
    await studentWrite(s);
    expect(s.input).toHaveBeenCalledWith({ id: USER, isDemo: true });
  });
});

describe('studentWrite: a refused input', () => {
  it('answers that it failed without opening a client, writing or refreshing', async () => {
    const s = spec({ input: () => refuse() });
    expect(await studentWrite(s)).toEqual({ ok: false });
    expect(steps).toEqual(['user', 'input']);
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('answers with what the refusal says', async () => {
    const s = spec({ input: () => refuse({ error: 'ההערה ריקה.' }) });
    expect(await studentWrite(s)).toEqual({ ok: false, error: 'ההערה ריקה.' });
  });

  it('logs a refusal that names a code, with the student’s id', async () => {
    const s = spec({ input: () => refuse({}, 'update:id') });
    expect(await studentWrite(s)).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('test.write', { userId: USER, status: 'error', code: 'update:id' });
  });
});

describe('studentWrite: a failed write', () => {
  it('logs the failure’s code and does not refresh', async () => {
    const s = spec({ write: async () => 'not_found' });
    expect(await studentWrite(s)).toEqual({ ok: false });
    expect(logEvent).toHaveBeenCalledWith('test.write', { userId: USER, status: 'error', code: 'not_found' });
    expect(s.refresh).not.toHaveBeenCalled();
  });

  it('answers with the write’s own failure message when it has one', async () => {
    const s = { ...spec({ write: async () => 'db' }), failed: { error: 'לא הצלחנו לשמור. נסה שוב.' } };
    expect(await studentWrite(s)).toEqual({ ok: false, error: 'לא הצלחנו לשמור. נסה שוב.' });
  });

  it('logs nothing when the write saved', async () => {
    await studentWrite(spec());
    expect(logEvent).not.toHaveBeenCalled();
  });

  it('saves without a refresh when the write names none', async () => {
    const { event, input, write } = spec();
    expect(await studentWrite({ event, input, write })).toEqual({ ok: true });
  });
});

describe('studentWrite: a write that decides for itself', () => {
  it('answers with a refusal the write makes after reading the database, without logging or refreshing', async () => {
    const conflicts = [{ title: 'הרצאה' }];
    const s = spec({ write: async () => refuse({ conflicts }) });
    expect(await studentWrite(s)).toEqual({ ok: false, conflicts });
    expect(logEvent).not.toHaveBeenCalled();
    expect(s.refresh).not.toHaveBeenCalled();
  });

  it('logs a refusal by the write that names a code', async () => {
    const s = spec({ write: async () => refuse({ failed: true }, 'block.create:load') });
    expect(await studentWrite(s)).toEqual({ ok: false, failed: true });
    expect(logEvent).toHaveBeenCalledWith('test.write', { userId: USER, status: 'error', code: 'block.create:load' });
  });

  it('answers with what a saved write hands back, and refreshes', async () => {
    const s = spec({ write: async () => saved({ id: 'rule-1' }) });
    expect(await studentWrite(s)).toEqual({ ok: true, id: 'rule-1' });
    expect(s.refresh).toHaveBeenCalled();
    expect(logEvent).not.toHaveBeenCalled();
  });
});

describe('failure: reading the database’s answer', () => {
  it('is null when the write saved', () => {
    expect(failure({ error: null })).toBeNull();
    expect(failure({ data: [{ id: '1' }], error: null }, { rowRequired: true })).toBeNull();
  });

  it('is "db" for a database error', () => {
    expect(failure({ error: { code: '42501' } })).toBe('db');
    expect(failure({ data: null, error: { code: '42501' } }, { rowRequired: true })).toBe('db');
  });

  it('is the database’s own code when asked for it, or "db" when there is none', () => {
    expect(failure({ error: { code: '42501' } }, { dbCode: true })).toBe('42501');
    expect(failure({ error: {} }, { dbCode: true })).toBe('db');
  });

  it('is "not_found" when a row had to change and none did (not the student’s, or gone)', () => {
    expect(failure({ data: [], error: null }, { rowRequired: true })).toBe('not_found');
    expect(failure({ data: null, error: null }, { rowRequired: true })).toBe('not_found');
  });

  it('does not ask for a row unless told to', () => {
    expect(failure({ data: [], error: null })).toBeNull();
  });

  it('counts a repeated request (the same request id again) as saved, when told to', () => {
    expect(failure({ error: { code: '23505' } }, { repeatOk: true })).toBeNull();
    expect(failure({ error: { code: '23505' } })).toBe('db');
    expect(failure({ error: { code: '42501' } }, { repeatOk: true })).toBe('db');
  });
});
