import 'server-only';
import { isEmptyExport, sourceHealth, type SourceHealth, type SourceKind } from '@/domain/source-health';
import type { createSupabaseServerClient } from '@/server/supabase/server';

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** A connected source and its state. */
export type ConnectedSource = SourceHealth & { id: string; urlHost: string };

/** `failed`: the read itself failed, so `source` is null without meaning "not connected". */
export type SourceAnswer<S = ConnectedSource> = { failed: boolean; source: S | null };

/**
 * The student's source of a kind and its state at `now`, read with their own client (RLS).
 * "The" source is the first one they connected (the oldest); null when none is connected.
 */
export async function loadSourceHealth(supabase: Client, kind: SourceKind, now: number): Promise<SourceAnswer> {
  const { data, error } = await supabase
    .from('calendar_sources')
    .select('id, url_host, status, created_at, last_success_at, last_error_code')
    .eq('kind', kind)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error || !data) return { failed: Boolean(error), source: null };
  return { failed: false, source: { id: data.id, urlHost: data.url_host, ...sourceHealth(kind, data, now) } };
}

/** The same, with whether the latest successful sync read an empty export (one more read). */
export async function loadSourceDetail(
  supabase: Client,
  kind: SourceKind,
  now: number,
): Promise<SourceAnswer<ConnectedSource & { emptyExport: boolean }>> {
  const { failed, source } = await loadSourceHealth(supabase, kind, now);
  if (!source) return { failed, source: null };
  const { data: lastSuccess } = await supabase
    .from('sync_runs')
    .select('counts')
    .eq('source_id', source.id)
    .eq('outcome', 'success')
    .order('finished_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  return { failed: false, source: { ...source, emptyExport: isEmptyExport(lastSuccess?.counts) } };
}
