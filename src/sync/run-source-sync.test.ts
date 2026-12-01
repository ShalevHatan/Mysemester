import { afterEach, describe, expect, it, vi } from 'vitest';

// The database refuses any other kind (calendar_sources_kind_host_check), so this
// path is reachable only with a fake client: a minimal chainable stand-in.
const calls: string[] = [];
function query(result: unknown) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'update', 'insert']) q[m] = () => q;
  q.single = async () => result;
  q.maybeSingle = async () => result;
  q.then = (resolve: (v: unknown) => void) => resolve({ error: null });
  return q;
}

vi.mock('@/server/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: [{ result: 'claimed', user_id: 'u1', consecutive_failures: 0 }], error: null }),
    from: (table: string) => {
      calls.push(table);
      if (table === 'calendar_sources') return query({ data: { kind: 'canvas' }, error: null });
      if (table === 'sync_runs') return query({ data: { id: 'r1' }, error: null });
      return query({ data: null, error: { message: 'must not be read' } });
    },
  }),
}));

describe('runSourceSync with an unknown kind', () => {
  afterEach(() => vi.restoreAllMocks());

  it('fails with db and never reads the secret or fetches', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const { runSourceSync } = await import('./run-source-sync');
    const fetchImpl = vi.fn();
    const r = await runSourceSync('s1', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(r).toEqual({ outcome: 'error', code: 'db' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(calls).not.toContain('calendar_source_secrets');
  });
});
