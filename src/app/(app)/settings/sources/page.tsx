import { connection } from 'next/server';
import { Suspense, type ReactNode } from 'react';
import { ConnectForm } from '@/components/sources/ConnectForm';
import { CourseMatchList, type MatchOption, type PendingCourse } from '@/components/sources/CourseMatchList';
import { SourceCard, SOURCE_HEADING_ID, SOURCE_TITLE, type SourceView } from '@/components/sources/SourceCard';
import { SettingsNav } from '@/components/settings/SettingsNav';
import { PAGE_HEADING_ID } from '@/components/sources/heading-ids';
import { SourcesAnnouncement, SourcesAnnouncer } from '@/components/sources/SourcesAnnouncer';
import { isEmptyExport } from '@/lib/sync/empty-export';
import { isStale } from '@/lib/sync/freshness';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';

// Applies to the Server Actions used on this page: connect and refresh run a sync.
export const maxDuration = 300;

export const metadata = { title: 'מקורות' };

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const MOODLE_EXPORT_PAGE = 'https://moodle27.braude.ac.il/calendar/export.php';
const YEDION_PAGE = 'https://info.braude.ac.il/yedion/fireflyweb.aspx';

/** A link out to the page the export link is copied from (opens in a new tab). */
function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline underline-offset-4">
      {children}
      <span className="sr-only"> (בחלון חדש)</span>
    </a>
  );
}

function Instructions() {
  return (
    <section aria-labelledby="how-title" className="flex flex-col gap-3">
      <h2 id="how-title" className="text-lg font-semibold">
        איך מוצאים את הקישור
      </h2>
      <ol className="list-decimal ps-6 leading-8">
        <li>
          ודא שאתה מחובר למודל: <ExternalLink href="https://moodle27.braude.ac.il/">moodle27.braude.ac.il</ExternalLink>
        </li>
        <li>
          פתח את עמוד ייצוא לוח השנה: <ExternalLink href={MOODLE_EXPORT_PAGE}>ייצוא לוח שנה במודל</ExternalLink>
        </li>
        <li>בחר ״כל האירועים״ ו״אירועים אחרונים וקרובים״</li>
        <li>לחץ ״קבל כתובת לוח שנה״, העתק את הקישור שמופיע והדבק אותו כאן</li>
      </ol>
      <p className="text-sm text-text-muted">
        אם העמוד מבקש להתחבר, התחבר למודל ופתח אותו שוב. הקישור מתחיל ב־<span dir="ltr">moodle27.braude.ac.il/calendar/export_execute.php</span>.
      </p>
    </section>
  );
}

/** The user's first source of `kind` as the card shows it, or null when none is connected. */
async function loadSource(supabase: Supabase, kind: 'moodle' | 'yedion'): Promise<SourceView | null> {
  const { data: source } = await supabase
    .from('calendar_sources')
    .select('id, url_host, status, last_success_at, last_error_code')
    .eq('kind', kind)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!source) return null;

  const { data: lastSuccess } = await supabase
    .from('sync_runs')
    .select('counts')
    .eq('source_id', source.id)
    .eq('outcome', 'success')
    .order('finished_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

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

  return {
    id: source.id,
    urlHost: source.url_host,
    status: source.status,
    lastSuccessAt: source.last_success_at,
    lastErrorCode: source.last_error_code,
    // Nothing synced yet means nothing to be stale: the status line already says so.
    stale: source.last_success_at !== null && isStale(source.last_success_at, source.last_error_code, Date.now(), kind),
    emptyExport: isEmptyExport(lastSuccess?.counts),
    totals,
  };
}

/** Courses whose Yedion name waits for the student, one row per course, and the coded courses to join them to. */
async function loadMatches(supabase: Supabase): Promise<{ pending: PendingCourse[]; options: MatchOption[] }> {
  const { data: aliases } = await supabase
    .from('course_aliases')
    .select('course_id, raw_name')
    .eq('confirmed', false)
    .order('raw_name');
  const pending = new Map<string, PendingCourse>();
  for (const a of aliases ?? []) {
    if (!pending.has(a.course_id)) pending.set(a.course_id, { courseId: a.course_id, name: a.raw_name });
  }
  if (pending.size === 0) return { pending: [], options: [] };

  const { data: coded } = await supabase
    .from('courses')
    .select('id, name')
    .not('code', 'is', null)
    .is('archived_at', null)
    .order('name');
  return { pending: [...pending.values()], options: (coded ?? []).filter((c) => !pending.has(c.id)) };
}

async function Sources() {
  // Request-time data: the session and the student's rows.
  await connection();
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

  return (
    <>
      {moodle ? (
        <SourceCard kind="moodle" source={moodle} />
      ) : (
        <>
          <Instructions />
          <ConnectForm kind="moodle" />
        </>
      )}
      {yedion ? (
        <SourceCard kind="yedion" source={yedion} />
      ) : (
        <section
          aria-labelledby={SOURCE_HEADING_ID.yedion}
          className="flex flex-col gap-3 border-t border-neutral-300 pt-6"
        >
          <h2 id={SOURCE_HEADING_ID.yedion} tabIndex={-1} className="text-lg font-semibold">
            {SOURCE_TITLE.yedion}
          </h2>
          <ol className="list-decimal ps-6 leading-8">
            <li>
              ודא שאתה מחובר לתחנת המידע: <ExternalLink href={YEDION_PAGE}>תחנת המידע</ExternalLink>
            </li>
            <li>פתח את היומן האישי ובחר בסנכרון ליומן Google</li>
            <li>העתק את הקישור שמופיע והדבק אותו כאן</li>
          </ol>
          <p className="text-sm text-text-muted">
            הקישור מתחיל ב־<span dir="ltr">info.braude.ac.il/yedion/fireflyweb.aspx?prgname=PublicHours</span>. שמות התפריטים בתחנת המידע עשויים להשתנות.
          </p>
          <ConnectForm kind="yedion" />
        </section>
      )}
      {matches.pending.length > 0 ? <CourseMatchList pending={matches.pending} options={matches.options} /> : null}
    </>
  );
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
