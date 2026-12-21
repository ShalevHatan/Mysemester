'use server';

import { revalidatePath } from 'next/cache';
import { REPORTED_SKIPS, type SourceErrorCode, type SyncResultView } from '@/lib/sync/error-messages';
import { requireLiveUser, requireUser } from '@/server/auth/require-user';
import { encryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';
import { runSourceSync } from '@/sync/run-source-sync';
import { type SourceKind, validateSourceUrl } from '@/sync/source-url';
import { isUuid } from '@/domain/uuid';

/** The form's state between submits (useActionState). */
export type ConnectState = { error: SourceErrorCode | null };

// Server-enforced cooldown between user-started syncs of one source (claim_source_sync).
const USER_SYNC_INTERVAL = '2 minutes';
const KINDS: readonly SourceKind[] = ['moodle', 'yedion'];
// Each kind lives on exactly one host (calendar_sources_kind_host_check).

function revalidateSourceViews(): void {
  revalidatePath('/settings/sources');
  revalidatePath('/welcome');
  revalidatePath('/');
}

/**
 * Validates, seals and stores the pasted link of `kind`, then syncs once.
 * The form binds `kind` (`connectSource.bind(null, kind)` or a wrapper); the server checks it again.
 * The link is never returned, logged or revalidated into the UI: the state carries a code only.
 */
export async function connectSource(kind: SourceKind, _prev: ConnectState, formData: FormData): Promise<ConnectState> {
  const claims = await requireLiveUser();
  const userId = claims.sub;
  if (!KINDS.includes(kind)) return { error: 'invalid' };
  // A demo account never connects real sources (design §9).
  if (claims.is_anonymous === true) return { error: 'demo' };

  const raw = formData.get('url');
  if (typeof raw !== 'string' || !raw.trim()) return { error: 'invalid' };
  const checked = validateSourceUrl(kind, raw);
  if (!checked.ok) return { error: checked.reason };

  // Check the key before writing anything, so a missing key cannot leave a source without a secret.
  let tokenKey: ReturnType<typeof loadTokenKey>;
  try {
    tokenKey = loadTokenKey();
  } catch {
    logEvent('sources.connect', { userId, status: 'error', code: 'token_key' });
    return { error: 'save_failed' };
  }

  const supabase = await createSupabaseServerClient();

  // Each connect syncs at once, past the per-source cooldown, so the database counts them per user.
  const allowed = await supabase.rpc('note_source_connect');
  if (allowed.error) return { error: 'save_failed' };
  if (allowed.data !== true) {
    logEvent('sources.connect', { userId, status: 'skipped', code: 'too_many_connects' });
    return { error: 'too_many_connects' };
  }

  // Reconnecting reuses the row for (kind, host); RLS scopes the lookup to this user.
  const existing = await supabase
    .from('calendar_sources')
    .select('id')
    .eq('kind', kind)
    .eq('url_host', checked.host)
    .maybeSingle();
  if (existing.error) return { error: 'save_failed' };

  let sourceId = existing.data?.id;
  const created = !sourceId;
  if (!sourceId) {
    const inserted = await supabase
      .from('calendar_sources')
      .insert({ user_id: userId, kind, url_host: checked.host })
      .select('id')
      .single();
    if (inserted.error || !inserted.data) return { error: 'save_failed' };
    sourceId = inserted.data.id;
  }
  // put_source_secret also clears the old failure (status, counter, error code), after the link is saved.

  const sealed = encryptSecret(checked.url.href, tokenKey, 1, `${userId}:${sourceId}`);
  const put = await supabase.rpc('put_source_secret', {
    p_source_id: sourceId,
    p_ciphertext: sealed.ciphertext,
    p_iv: sealed.iv,
    p_auth_tag: sealed.authTag,
    p_key_version: sealed.keyVersion,
  });
  if (put.error) {
    // Do not leave a source without a secret behind.
    if (created) await supabase.from('calendar_sources').delete().eq('id', sourceId);
    logEvent('sources.connect', { sourceId, userId, status: 'error', code: 'save_failed' });
    return { error: 'save_failed' };
  }

  if (kind === 'yedion') {
    // Courses made before stage 3 get their Moodle alias only on the next Moodle sync.
    // Sync Moodle first, so the Yedion sync matches them by name instead of making twins.
    // Its result (or cooldown) does not change what this connect reports.
    for (const moodleId of await activeSourceIds(supabase, 'moodle')) {
      await runSourceSync(moodleId, { minInterval: USER_SYNC_INTERVAL });
    }
  }

  // A newly saved link is synced at once, even within the 2-minute cooldown of an earlier
  // attempt: the student just replaced the link and expects to see whether it works.
  // The per-host cap in claim_source_sync still applies.
  const result = await runSourceSync(sourceId);
  logEvent('sources.connect', { sourceId, userId, status: result.outcome, code: result.code });
  revalidateSourceViews();
  // The link is saved either way; a cooldown or busy-host skip is reported, not shown as a completed sync.
  if (result.outcome === 'error') return { error: result.code ?? 'internal' };
  if (result.outcome === 'skipped_locked' && REPORTED_SKIPS.has(result.code ?? '')) return { error: result.code! };
  return { error: null };
}

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** The user's sources of `kind` that are not disabled, oldest first (RLS scopes them to the user). */
async function activeSourceIds(supabase: ServerClient, kind: SourceKind): Promise<string[]> {
  const { data } = await supabase
    .from('calendar_sources')
    .select('id')
    .eq('kind', kind)
    .neq('status', 'disabled')
    .order('created_at', { ascending: true });
  return (data ?? []).map((s) => s.id);
}

/**
 * Syncs all the user's active sources now: Moodle first, then the Yedion, so new Moodle
 * courses exist before the Yedion matches names. The database refuses a source tried in
 * the last 2 minutes (cooldown).
 */
export async function refreshSources(): Promise<{ results: SyncResultView[] }> {
  const claims = await requireUser();
  // A demo account has no real sources to refresh (design §9), and each refused try used to cost a row.
  if (claims.is_anonymous === true) return { results: [] };
  const supabase = await createSupabaseServerClient();
  const results: SyncResultView[] = [];
  for (const kind of KINDS) {
    for (const sourceId of await activeSourceIds(supabase, kind)) {
      const r = await runSourceSync(sourceId, { minInterval: USER_SYNC_INTERVAL });
      results.push({ sourceId, outcome: r.outcome, code: r.code, kind });
    }
  }
  revalidateSourceViews();
  return { results };
}

/** Removes the source and its sealed link. Courses, assignments and exams stay; Yedion sessions go with it. */
export async function disconnectSource(sourceId: string): Promise<{ error: boolean }> {
  const claims = await requireUser();
  if (!isUuid(sourceId)) return { error: true };
  const supabase = await createSupabaseServerClient();
  // The secret and run history go with the source row (ON DELETE CASCADE); RLS limits this to the owner.
  const del = await supabase.from('calendar_sources').delete().eq('id', sourceId).eq('user_id', claims.sub);
  logEvent('sources.disconnect', { sourceId, userId: claims.sub, status: del.error ? 'error' : 'success' });
  revalidateSourceViews();
  return { error: Boolean(del.error) };
}

/** The student says the Yedion course `fromId` is the same as `intoId`: everything moves into `intoId`. */
export async function mergeCourse(fromId: string, intoId: string): Promise<{ error: boolean }> {
  const claims = await requireUser();
  if (!isUuid(fromId) || !isUuid(intoId) || fromId === intoId) return { error: true };
  const supabase = await createSupabaseServerClient();
  // merge_courses checks ownership of both and refuses two coded courses.
  const { error } = await supabase.rpc('merge_courses', { p_from: fromId, p_into: intoId });
  logEvent('courses.merge', { userId: claims.sub, status: error ? 'error' : 'success', code: error?.code });
  revalidateSourceViews();
  return { error: Boolean(error) };
}

/** The student says this course has no twin: its names stop asking for a match. */
export async function keepCourseSeparate(courseId: string): Promise<{ error: boolean }> {
  const claims = await requireUser();
  if (!isUuid(courseId)) return { error: true };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('confirm_course_separate', { p_course_id: courseId });
  logEvent('courses.keep_separate', { userId: claims.sub, status: error ? 'error' : 'success', code: error?.code });
  revalidateSourceViews();
  return { error: Boolean(error) };
}
