import 'server-only';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * What every student write answers: saved, or not. `F` is what a screen gets with a failure
 * (a message, or errors per field); nothing by default.
 */
export type WriteResult<F extends object = object> = { ok: true } | ({ ok: false } & F);

/** What a write works with: the student's own client (RLS) and their id. */
export type WriteContext = { supabase: Client; userId: string };

/** The answer to an input that was refused. Made with refuse(). */
class Refusal<F extends object> {
  constructor(
    readonly answer: F,
    readonly code: string | undefined,
  ) {}
}

/**
 * Refuses what the browser sent: nothing is written. `answer` is what the screen gets with the
 * failure; a `code` puts the refusal in the log (most refusals are not logged).
 */
export function refuse<F extends object = object>(answer?: F, code?: string): Refusal<F> {
  return new Refusal((answer ?? {}) as F, code);
}

type Spec<I, F extends object> = {
  /** The name of this write in the log, e.g. `home.status`. */
  event: string;
  /** Checks what the browser sent: the checked input, or refuse(). Runs only for a signed-in user. */
  input: () => I | Refusal<NoInfer<F>>;
  /** Writes. Answers null when it saved, or the failure's code for the log (see failure()). */
  write: (ctx: WriteContext, input: I) => Promise<string | null>;
  /** The pages to refresh (revalidatePath). Runs only after the write saved. */
  refresh?: (input: I) => void;
  /** What the screen gets when the write fails. */
  failed?: F;
};

/**
 * One write by the student, always in this order: who the user is (a visitor who is not signed
 * in is sent to /login before anything they sent is read), then the input, then the write
 * through their own client, then the log line for a failure or the refresh for a success.
 */
export async function studentWrite<I, F extends object = object>(spec: Spec<I, F>): Promise<WriteResult<F>> {
  const claims = await requireUser();
  const fail = (code: string) => logEvent(spec.event, { userId: claims.sub, status: 'error', code });

  const input = spec.input();
  if (input instanceof Refusal) {
    if (input.code) fail(input.code);
    return { ok: false, ...input.answer };
  }

  const supabase = await createSupabaseServerClient();
  const code = await spec.write({ supabase, userId: claims.sub }, input);
  if (code !== null) {
    fail(code);
    return { ok: false, ...(spec.failed as F) };
  }
  spec.refresh?.(input);
  return { ok: true };
}

type DbAnswer = { error: { code?: string } | null; data?: unknown };

/**
 * Reads the database's answer to a write: null when it saved, else the failure's code.
 * - `rowRequired`: no row changed is a failure, "not_found" (the row is not the student's, or
 *   is gone). The query must end with `.select('id')` for the rows to come back.
 * - `repeatOk`: a repeated request (the same client request id, error 23505) already saved.
 * - `dbCode`: the code is the database's own (e.g. "42501") instead of "db".
 */
export function failure(res: DbAnswer, opts: { rowRequired?: boolean; repeatOk?: boolean; dbCode?: boolean } = {}): string | null {
  if (res.error) {
    if (opts.repeatOk && res.error.code === '23505') return null;
    return opts.dbCode ? (res.error.code ?? 'db') : 'db';
  }
  if (opts.rowRequired && !(Array.isArray(res.data) && res.data.length > 0)) return 'not_found';
  return null;
}
