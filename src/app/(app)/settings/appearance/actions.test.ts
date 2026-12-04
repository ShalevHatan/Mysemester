import { beforeEach, describe, expect, it, vi } from 'vitest';

const set = vi.fn();
const requireUser = vi.fn(async () => ({ sub: '00000000-0000-0000-0000-00000000000a' }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ cookies: async () => ({ set }) }));
vi.mock('@/server/auth/require-user', () => ({ requireUser }));

const { setCanvasTheme } = await import('./actions');

beforeEach(() => {
  set.mockClear();
  requireUser.mockClear();
});

describe('setCanvasTheme', () => {
  it('writes a known theme to a year-long, http-only cookie for the whole site', async () => {
    expect(await setCanvasTheme('black')).toEqual({ ok: true });
    expect(set).toHaveBeenCalledTimes(1);
    const [name, value, options] = set.mock.calls[0];
    expect(name).toBe('canvas');
    expect(value).toBe('black');
    expect(options).toMatchObject({ path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 });
  });

  it('rejects anything that is not a known theme and writes nothing', async () => {
    for (const value of ['blue', '', 'black; Path=/', 7, null] as unknown as string[]) {
      expect(await setCanvasTheme(value)).toEqual({ ok: false });
    }
    expect(set).not.toHaveBeenCalled();
  });

  it('asks for the signed-in user first', async () => {
    await setCanvasTheme('pink');
    expect(requireUser).toHaveBeenCalledTimes(1);
  });
});
