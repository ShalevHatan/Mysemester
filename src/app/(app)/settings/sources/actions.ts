'use server';

import { revalidatePath } from 'next/cache';
import { REPORTED_SKIPS, type SourceErrorCode, type SyncResultView } from '@/lib/sync/error-messages';
import { requireUser } from '@/server/auth/require-user';
import { encryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';
import { runSourceSync } from '@/sync/run-source-sync';
import { validateMoodleUrl } from '@/sync/source-url';

export type ConnectState = { error: SourceErrorCode | null };

// Server-enforced cooldown between user-started syncs of one source (claim_source_sync).
const USER_SYNC_INTERVAL = '2 minutes';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function revalidateSourceViews(): void {
  revalidatePath('/settings/sources');
  revalidatePath('/');
}

/**
 * Validates, seals and stores the pasted export link, then syncs once.
 * The link is never returned, logged or revalidated into the UI: the state carries a code only.
 */
export async function connectMoodleSource(_prev: ConnectState, formData: FormData): Promise<ConnectState> {
  const claims = await requireUser();
  const userId = claims.sub;

  const raw = formData.get('url');
  if (typeof raw !== 'string' || !raw.trim()) return { error: 'invalid' };
  const checked = validateMoodleUrl(raw);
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

  // Reconnecting reuses the row for (moodle, host); RLS scopes the lookup to this user.
  const existing = await supabase
    .from('calendar_sources')
    .select('id')
    .eq('kind', 'moodle')
    .eq('url_host', checked.host)
    .maybeSingle();
  if (existing.error) return { error: 'save_failed' };

  let sourceId = existing.data?.id;
  const created = !sourceId;
  if (!sourceId) {
    const inserted = await supabase
      .from('calendar_sources')
      .insert({ user_id: userId, kind: 'moodle', url_host: checked.host })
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

  // A first connect has no last attempt and passes the 2-minute cooldown.
  const result = await runSourceSync(sourceId, { minInterval: USER_SYNC_INTERVAL });
  logEvent('sources.connect', { sourceId, userId, status: result.outcome, code: result.code });
  revalidateSourceViews();
  // The link is saved either way; a cooldown or busy-host skip is reported, not shown as a completed sync.
  if (result.outcome === 'error') return { error: result.code ?? 'internal' };
  if (result.outcome === 'skipped_locked' && REPORTED_SKIPS.has(result.code ?? '')) return { error: result.code! };
  return { error: null };
}

/** Syncs the user's active sources now. The database refuses a source tried in the last 2 minutes (cooldown). */
export async function refreshSources(): Promise<{ results: SyncResultView[] }> {
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from('calendar_sources')
    .select('id')
    .eq('kind', 'moodle')
    .neq('status', 'disabled');

  const results: SyncResultView[] = [];
  for (const source of data ?? []) {
    const r = await runSourceSync(source.id, { minInterval: USER_SYNC_INTERVAL });
    results.push({ sourceId: source.id, outcome: r.outcome, code: r.code });
  }
  revalidateSourceViews();
  return { results };
}

/** Removes the source and its sealed link. Courses and assignments stay. */
export async function disconnectSource(sourceId: string): Promise<{ error: boolean }> {
  const claims = await requireUser();
  if (!UUID.test(sourceId)) return { error: true };
  const supabase = await createSupabaseServerClient();
  // The secret and run history go with the source row (ON DELETE CASCADE); RLS limits this to the owner.
  const del = await supabase.from('calendar_sources').delete().eq('id', sourceId).eq('user_id', claims.sub);
  logEvent('sources.disconnect', { sourceId, userId: claims.sub, status: del.error ? 'error' : 'success' });
  revalidateSourceViews();
  return { error: Boolean(del.error) };
}
