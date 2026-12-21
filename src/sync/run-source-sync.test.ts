import { afterEach, describe, expect, it, vi } from 'vitest';

// The database refuses any other kind (calendar_sources_kind_host_check), so this
// path is reachable only with a fake client: a minimal chainable stand-in.
const calls: string[] = [];
const state = { sourceUpdateFails: false };
/**
 * A stand-in for a Supabase query: every builder method returns it, asking for one row gives
 * `result`, and awaiting it gives `awaited()`.
 */
function query(result: unknown, awaited: () => unknown = () => ({ error: null })) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'update', 'insert']) q[m] = () => q;
  q.single = async () => result;
  q.maybeSingle = async () => result;
  q.then = (resolve: (v: unknown) => void) => resolve(awaited());
  return q;
}

vi.mock('@/server/supabase/admin', () => ({
  createAdminClient: () => ({
    rpc: async () => ({ data: [{ result: 'claimed', user_id: 'u1', consecutive_failures: 0 }], error: null }),
    from: (table: string) => {
      calls.push(table);
      if (table === 'calendar_sources') {
        return query({ data: { kind: 'canvas' }, error: null }, () => ({ error: state.sourceUpdateFails ? { message: 'down' } : null }));
      }
      if (table === 'sync_runs') return query({ data: { id: 'r1' }, error: null });
      return query({ data: null, error: { message: 'must not be read' } });
    },
  }),
}));

describe('runSourceSync with an unknown kind', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    state.sourceUpdateFails = false;
  });

  it('fails with db and never reads the secret or fetches', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const { runSourceSync } = await import('./run-source-sync');
    const fetchImpl = vi.fn();
    const r = await runSourceSync('s1', { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(r).toEqual({ outcome: 'error', code: 'db' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(calls).not.toContain('calendar_source_secrets');
  });

  it('says so in the log when the source row could not be updated after the run', async () => {
    state.sourceUpdateFails = true;
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const { runSourceSync } = await import('./run-source-sync');
    await runSourceSync('s1', { fetchImpl: vi.fn() as unknown as typeof fetch });
    const events = out.mock.calls.map((c) => JSON.parse(String(c[0])));
    expect(events).toContainEqual(expect.objectContaining({ event: 'sync.source_update', sourceId: 's1', userId: 'u1', status: 'error' }));
  });

  it('writes no such line when the update went through', async () => {
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const { runSourceSync } = await import('./run-source-sync');
    await runSourceSync('s1', { fetchImpl: vi.fn() as unknown as typeof fetch });
    expect(out.mock.calls.map((c) => JSON.parse(String(c[0])).event)).toEqual(['sync.run']);
  });
});
