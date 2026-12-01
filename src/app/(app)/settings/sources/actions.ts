'use server';

import { revalidatePath } from 'next/cache';
import type { SourceErrorCode } from '@/lib/sync/error-messages';
import { requireUser } from '@/server/auth/require-user';
import { encryptSecret, loadTokenKey } from '@/server/crypto/secret-box';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';
import { runSourceSync } from '@/sync/run-source-sync';
import { validateMoodleUrl } from '@/sync/source-url';

export type ConnectState = { error: SourceErrorCode | null };
export type RefreshResult = { sourceId: string; outcome: string; code?: string };

const REFRESH_COOLDOWN_MS = 2 * 60 * 1000;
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
  } else {
    // A fresh link re-enables a disabled or failing source and clears the old error.
    await supabase
      .from('calendar_sources')
      .update({ status: 'active', consecutive_failures: 0, last_error_code: null })
      .eq('id', sourceId);
  }

  const sealed = encryptSecret(checked.url.href, loadTokenKey(), 1, `${userId}:${sourceId}`);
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

  const result = await runSourceSync(sourceId);
  logEvent('sources.connect', { sourceId, userId, status: result.outcome, code: result.code });
  revalidateSourceViews();
  return { error: result.outcome === 'error' ? (result.code ?? 'internal') : null };
}

/** Syncs the user's active sources now. A source tried in the last 2 minutes answers rate_limited without a run. */
export async function refreshSources(): Promise<{ results: RefreshResult[] }> {
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from('calendar_sources')
    .select('id, last_attempt_at')
    .eq('kind', 'moodle')
    .neq('status', 'disabled');

  const results: RefreshResult[] = [];
  for (const source of data ?? []) {
    const last = source.last_attempt_at ? Date.parse(source.last_attempt_at) : null;
    if (last !== null && Date.now() - last < REFRESH_COOLDOWN_MS) {
      results.push({ sourceId: source.id, outcome: 'rate_limited', code: 'rate_limited' });
      continue;
    }
    const r = await runSourceSync(source.id);
    results.push({ sourceId: source.id, outcome: r.outcome, code: r.code });
  }
  revalidateSourceViews();
  return { results };
}

/** Removes the source and its sealed link. Courses and assignments stay. */
export async function disconnectSource(sourceId: string): Promise<void> {
  const claims = await requireUser();
  if (!UUID.test(sourceId)) return;
  const supabase = await createSupabaseServerClient();
  // The secret and run history go with the source row (ON DELETE CASCADE); RLS limits this to the owner.
  const del = await supabase.from('calendar_sources').delete().eq('id', sourceId).eq('user_id', claims.sub);
  logEvent('sources.disconnect', { sourceId, userId: claims.sub, status: del.error ? 'error' : 'success' });
  revalidateSourceViews();
}
