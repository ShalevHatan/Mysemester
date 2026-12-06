import 'server-only';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * What every student write answers: saved, or not. `F` is what a screen gets with a failure
 * (a message, or errors per field) and `S` what it gets with a success (an id, say); nothing
 * by default.
 */
export type WriteResult<F extends object = object, S extends object = object> = ({ ok: true } & S) | ({ ok: false } & F);

/** What a write works with: the student's own client (RLS) and their id. */
export type WriteContext = { supabase: Client; userId: string };

/** Who is writing, for an input check that depends on it. A demo account is an anonymous sign-in. */
export type Writer = { id: string; isDemo: boolean };

/** The answer to a write that was refused. Made with refuse(). */
class Refusal<F extends object> {
  constructor(
    readonly answer: F,
    readonly code: string | undefined,
  ) {}
}
export type { Refusal };

/**
 * Refuses the write: what the browser sent is not valid, or (from inside `write`) what was read
 * says it should not be saved, like a slot that is taken. `answer` is what the screen gets with
 * the failure; a `code` puts the refusal in the log (most refusals are not logged).
 */
export function refuse<F extends object = object>(answer?: F, code?: string): Refusal<F> {
  return new Refusal((answer ?? {}) as F, code);
}

/** A write that saved and hands something back to the screen. Made with saved(). */
class Saved<S extends object> {
  constructor(readonly extra: S) {}
}

/** From inside `write`: it saved, and the screen gets `extra` with the success (an id, say). */
export function saved<S extends object>(extra: S): Saved<S> {
  return new Saved(extra);
}

type Spec<I, F extends object, S extends object> = {
  /** The name of this write in the log, e.g. `home.status`. */
  event: string;
  /** Checks what the browser sent: the checked input, or refuse(). Runs only for a signed-in user. */
  input: (user: Writer) => I | Refusal<NoInfer<F>>;
  /**
   * Writes. Answers null when it saved (or saved() to hand something back), the failure's code
   * for the log (see failure()), or refuse() when what it read says not to save.
   */
  write: (ctx: WriteContext, input: I) => Promise<string | null | Refusal<NoInfer<F>> | Saved<S>>;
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
export async function studentWrite<I, F extends object = object, S extends object = object>(spec: Spec<I, F, S>): Promise<WriteResult<F, S>> {
  const claims = await requireUser();
  const fail = (code: string) => logEvent(spec.event, { userId: claims.sub, status: 'error', code });
  const refused = (refusal: Refusal<F>): WriteResult<F, S> => {
    if (refusal.code) fail(refusal.code);
    return { ok: false, ...refusal.answer };
  };

  const input = spec.input({ id: claims.sub, isDemo: claims.is_anonymous === true });
  if (input instanceof Refusal) return refused(input);

  const supabase = await createSupabaseServerClient();
  const outcome = await spec.write({ supabase, userId: claims.sub }, input);
  if (outcome instanceof Refusal) return refused(outcome);
  if (typeof outcome === 'string') {
    fail(outcome);
    return { ok: false, ...(spec.failed as F) };
  }
  spec.refresh?.(input);
  return outcome instanceof Saved ? { ok: true, ...outcome.extra } : ({ ok: true } as WriteResult<F, S>);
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
