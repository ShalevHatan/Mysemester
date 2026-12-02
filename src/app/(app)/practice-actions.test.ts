import { beforeEach, describe, expect, it, vi } from 'vitest';

const insert = vi.fn<(row: unknown) => Promise<{ error: null }>>(async () => ({ error: null }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/server/auth/require-user', () => ({ requireUser: vi.fn(async () => ({ sub: '00000000-0000-0000-0000-00000000000a' })) }));
vi.mock('@/server/log', () => ({ logEvent: vi.fn() }));
vi.mock('@/server/supabase/server', () => ({
  createSupabaseServerClient: async () => ({ from: () => ({ insert }) }),
}));

const { addSheet } = await import('./practice-actions');

const COURSE = '00000000-0000-4000-8000-000000000001';
const REQUEST = '00000000-0000-4000-8000-000000000002';

beforeEach(() => insert.mockClear());

describe('addSheet', () => {
  it('saves the sheet with a trimmed topic', async () => {
    expect(await addSheet(COURSE, ' דף 1 ', REQUEST, '  גבולות ')).toEqual({ error: false });
    expect(insert).toHaveBeenCalledWith({ course_id: COURSE, label: 'דף 1', client_request_id: REQUEST, topic: 'גבולות' });
  });

  it('leaves the topic out when none or a blank one is given', async () => {
    await addSheet(COURSE, 'דף 1', REQUEST);
    await addSheet(COURSE, 'דף 1', REQUEST, '   ');
    expect(insert).toHaveBeenNthCalledWith(1, { course_id: COURSE, label: 'דף 1', client_request_id: REQUEST });
    expect(insert).toHaveBeenNthCalledWith(2, { course_id: COURSE, label: 'דף 1', client_request_id: REQUEST });
  });

  it('refuses a topic longer than 80 characters without touching the database', async () => {
    expect(await addSheet(COURSE, 'דף 1', REQUEST, 'x'.repeat(81))).toEqual({ error: true });
    expect(insert).not.toHaveBeenCalled();
  });
});
