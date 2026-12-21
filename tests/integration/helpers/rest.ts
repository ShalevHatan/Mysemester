// Plain HTTP against the test stack's REST API, for tests that act as an attacker would:
// with a raw token (or none), around supabase-js and around the app.
export const API = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const PUBLISHABLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const SECRET = process.env.SUPABASE_SECRET_KEY!;

export type Reply = { status: number; body: unknown; headers: Headers };
type Options = { method?: string; token?: string; key?: string; body?: unknown; prefer?: string };

/** `path` is what follows /rest/v1/. Without `token` the request carries the publishable key only. */
export async function rest(path: string, opts: Options = {}): Promise<Reply> {
  const { method = 'GET', token, key = PUBLISHABLE, body, prefer = 'return=representation' } = opts;
  const res = await fetch(`${API}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      prefer,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}

/** The same request with the service role (bypasses row security): seeding and checking only. */
export const admin = (path: string, opts: Omit<Options, 'token' | 'key'> = {}) => rest(path, { ...opts, key: SECRET, token: SECRET });

/** The reply's rows; a body that is not a list has none. */
export const rows = (r: Reply): unknown[] => (Array.isArray(r.body) ? r.body : []);
