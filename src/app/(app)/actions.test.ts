import { beforeEach, describe, expect, it, vi } from 'vitest';

const revalidatePath = vi.fn();
const requireUser = vi.fn(async () => ({ sub: '00000000-0000-0000-0000-00000000000a' }));
const update = vi.fn();
const eq = vi.fn();
let result: { data: { id: string }[] | null; error: { message: string } | null } = { data: [], error: null };
let table = '';

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('@/server/auth/require-user', () => ({ requireUser }));
vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: async () => ({
    from: (name: string) => {
      table = name;
      const q = {
        update: (row: unknown) => {
          update(row);
          return q;
        },
        eq: (col: string, v: string) => {
          eq(col, v);
          return q;
        },
        select: async () => result,
      };
      return q;
    },
  }),
}));

const { setAssignmentStatus } = await import('./actions');

const ID = '00000000-0000-4000-8000-000000000001';

beforeEach(() => {
  revalidatePath.mockClear();
  requireUser.mockClear();
  update.mockClear();
  eq.mockClear();
  result = { data: [{ id: ID }], error: null };
  table = '';
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
});

describe('setAssignmentStatus', () => {
  it('writes the status only (never done_at) through the RLS client and revalidates the home', async () => {
    expect(await setAssignmentStatus(ID, 'done')).toEqual({ error: false });
    expect(requireUser).toHaveBeenCalled();
    expect(table).toBe('assignments');
    expect(update).toHaveBeenCalledWith({ status: 'done' });
    expect(eq).toHaveBeenCalledWith('id', ID);
    expect(revalidatePath).toHaveBeenCalledWith('/');
  });

  it.each(['not_started', 'in_progress'] as const)('accepts %s', async (status) => {
    expect(await setAssignmentStatus(ID, status)).toEqual({ error: false });
    expect(update).toHaveBeenCalledWith({ status });
  });

  it('rejects an id that is not a UUID without touching the database', async () => {
    expect(await setAssignmentStatus('1; drop table', 'done')).toEqual({ error: true });
    expect(update).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each(['not_relevant', 'DONE', '', 42, null])('rejects the status %o', async (status) => {
    expect(await setAssignmentStatus(ID, status as never)).toEqual({ error: true });
    expect(update).not.toHaveBeenCalled();
  });

  it('checks the user before validating input', async () => {
    await setAssignmentStatus('bad', 'done');
    expect(requireUser).toHaveBeenCalled();
  });

  it('reports a database error', async () => {
    result = { data: null, error: { message: 'boom' } };
    expect(await setAssignmentStatus(ID, 'done')).toEqual({ error: true });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('reports an error when no row was updated (not the student’s item, or gone)', async () => {
    result = { data: [], error: null };
    expect(await setAssignmentStatus(ID, 'done')).toEqual({ error: true });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
