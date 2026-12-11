import { Suspense } from 'react';
import type { MatchOption, PendingCourse } from '@/components/sources/CourseMatchList';
import type { SourceView } from '@/components/sources/SourceCard';
import { SourcesList, type SourceRead } from '@/components/sources/SourcesList';
import { SettingsNav } from '@/components/settings/SettingsNav';
import { PAGE_HEADING_ID } from '@/components/sources/heading-ids';
import { SourcesAnnouncement, SourcesAnnouncer } from '@/components/sources/SourcesAnnouncer';
import { wordsMatch } from '@/domain/course-name';
import { requireUser } from '@/server/auth/require-user';
import { loadSourceDetail } from '@/server/sources/health';
import { createSupabaseServerClient } from '@/server/supabase/server';

// Applies to the Server Actions used on this page: connect and refresh run a sync.
export const maxDuration = 300;

export const metadata = { title: 'מקורות' };

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** The user's first source of `kind` as the card shows it: null when none is connected, `failed` when it could not be read. */
async function loadSource(supabase: Supabase, kind: 'moodle' | 'yedion'): Promise<SourceRead> {
  const { failed, source } = await loadSourceDetail(supabase, kind, Date.now());
  if (!source) return { failed, source: null };

  let totals: SourceView['totals'];
  if (kind === 'yedion') {
    // What the student has now, not what the last run changed (an unchanged re-sync writes 0).
    const [sessions, exams] = await Promise.all([
      supabase.from('class_sessions').select('id', { count: 'exact', head: true }).eq('source_id', source.id),
      supabase
        .from('exams')
        .select('id', { count: 'exact', head: true })
        .eq('source', 'yedion')
        .is('missing_since', null),
    ]);
    if (!sessions.error && !exams.error) totals = { sessions: sessions.count ?? 0, exams: exams.count ?? 0 };
  }

  const view: SourceView = {
    id: source.id,
    urlHost: source.urlHost,
    label: source.label,
    lastSuccessAt: source.lastSuccessAt,
    lastErrorCode: source.lastErrorCode,
    accessLost: source.accessLost,
    // Nothing synced yet means nothing to be stale: the status line already says so.
    stale: source.synced && source.stale,
    emptyExport: source.emptyExport,
    totals,
  };
  return { failed: false, source: view };
}

/**
 * Courses whose Yedion name waits for the student, one row per course, and the coded courses to
 * join them to. A course no coded course could be (by wordsMatch) is `waiting`: not asked about,
 * it joins on its own when Moodle sends it.
 */
async function loadMatches(supabase: Supabase): Promise<{ pending: PendingCourse[]; waiting: PendingCourse[]; options: MatchOption[] }> {
  const { data: aliases } = await supabase
    .from('course_aliases')
    .select('course_id, raw_name')
    .eq('confirmed', false)
    .order('raw_name');
  const pending = new Map<string, PendingCourse>();
  for (const a of aliases ?? []) {
    if (!pending.has(a.course_id)) pending.set(a.course_id, { courseId: a.course_id, name: a.raw_name });
  }
  if (pending.size === 0) return { pending: [], waiting: [], options: [] };

  const { data: coded } = await supabase
    .from('courses')
    .select('id, name')
    .not('code', 'is', null)
    .is('archived_at', null)
    .order('name');
  const options = (coded ?? []).filter((c) => !pending.has(c.id));
  const all = [...pending.values()];
  const asked = (p: PendingCourse) => options.some((o) => wordsMatch(o.name, p.name));
  return { pending: all.filter(asked), waiting: all.filter((p) => !asked(p)), options };
}

async function Sources() {
  // Request-time data: the session and the student's rows.
  const claims = await requireUser();
  if (claims.is_anonymous === true) {
    return <p className="material p-5">בחשבון הדגמה אין חיבור למודל או לידיעון. הנתונים שמוצגים בדויים.</p>;
  }
  const supabase = await createSupabaseServerClient();
  const [moodle, yedion, matches] = await Promise.all([
    loadSource(supabase, 'moodle'),
    loadSource(supabase, 'yedion'),
    loadMatches(supabase),
  ]);

  return <SourcesList moodle={moodle} yedion={yedion} matches={matches} />;
}

export default function SourcesPage() {
  return (
    <SourcesAnnouncer>
      <div className="flex max-w-prose flex-col gap-6">
        <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="text-2xl font-semibold">
          מקורות
        </h1>
        <SettingsNav current="sources" />
        <SourcesAnnouncement />
        <Suspense fallback={<p role="status" className="text-text-muted">טוען…</p>}>
          <Sources />
        </Suspense>
      </div>
    </SourcesAnnouncer>
  );
}
