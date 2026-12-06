/**
 * A stand-in for the Supabase client in unit tests of Server Actions. It records every call
 * (`from`, `update`, `eq`, `rpc`, ...) and answers each awaited query with the next queued
 * answer; the last answer repeats.
 */
export function fakeSupabase() {
  const calls: { method: string; args: unknown[] }[] = [];
  let answers: unknown[] = [{ data: null, error: null }];

  const record = (method: string, args: unknown[]) => {
    calls.push({ method, args });
    return query;
  };
  // A query builder: every method chains, and awaiting it gives the next answer.
  const query: unknown = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === 'then') {
          return (resolve: (value: unknown) => void) => resolve(answers.length > 1 ? answers.shift() : answers[0]);
        }
        return (...args: unknown[]) => record(String(prop), args);
      },
    },
  );

  return {
    /** The client itself is not awaitable, only its queries are. */
    client: {
      from: (...args: unknown[]) => record('from', args),
      rpc: (...args: unknown[]) => record('rpc', args),
    },
    /** The answers of the next awaited queries, in order. */
    answer(...next: unknown[]) {
      answers = next;
    },
    /** The arguments of every call to a method, in order. */
    args: (method: string) => calls.filter((c) => c.method === method).map((c) => c.args),
    /** Whether the database was reached at all. */
    touched: () => calls.length > 0,
    reset() {
      calls.length = 0;
      answers = [{ data: null, error: null }];
    },
  };
}
