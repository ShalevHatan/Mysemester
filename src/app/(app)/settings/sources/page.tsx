import { connection } from 'next/server';
import { Suspense } from 'react';
import { ConnectForm } from '@/components/sources/ConnectForm';
import { MoodleSourceCard } from '@/components/sources/MoodleSourceCard';
import { PAGE_HEADING_ID } from '@/components/sources/heading-ids';
import { SourcesAnnouncement, SourcesAnnouncer } from '@/components/sources/SourcesAnnouncer';
import { isEmptyExport } from '@/lib/sync/empty-export';
import { isStale } from '@/lib/sync/freshness';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';

// Applies to the Server Actions used on this page: connect and refresh run a sync.
export const maxDuration = 300;

export const metadata = { title: 'מקורות · הסמסטר שלי' };

function Instructions() {
  return (
    <section aria-labelledby="how-title" className="flex flex-col gap-3">
      <h2 id="how-title" className="text-lg font-semibold">
        איך מוצאים את הקישור
      </h2>
      <ol className="list-decimal ps-6 leading-8">
        <li>לוח שנה</li>
        <li>ייצוא לוח שנה</li>
        <li>״כל האירועים״ + ״אירועים אחרונים וקרובים״</li>
        <li>קבל כתובת לוח שנה</li>
      </ol>
      <p className="text-sm text-text-muted">יש לאמת את שמות התפריטים מול המודל</p>
    </section>
  );
}

async function Sources() {
  // Request-time data: the session and the student's rows.
  await connection();
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data: source } = await supabase
    .from('calendar_sources')
    .select('id, url_host, status, last_success_at, last_error_code')
    .eq('kind', 'moodle')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!source) {
    return (
      <>
        <Instructions />
        <ConnectForm />
      </>
    );
  }

  const { data: lastSuccess } = await supabase
    .from('sync_runs')
    .select('counts')
    .eq('source_id', source.id)
    .eq('outcome', 'success')
    .order('finished_at', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  const emptyExport = isEmptyExport(lastSuccess?.counts);

  return (
    <MoodleSourceCard
      source={{
        id: source.id,
        urlHost: source.url_host,
        status: source.status,
        lastSuccessAt: source.last_success_at,
        lastErrorCode: source.last_error_code,
        stale: isStale(source.last_success_at, source.last_error_code),
        emptyExport,
      }}
    />
  );
}

export default function SourcesPage() {
  return (
    <SourcesAnnouncer>
      <div className="flex max-w-prose flex-col gap-6">
        <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="text-2xl font-semibold">
          מקורות
        </h1>
        <SourcesAnnouncement />
        <Suspense fallback={<p role="status" className="text-text-muted">טוען…</p>}>
          <Sources />
        </Suspense>
      </div>
    </SourcesAnnouncer>
  );
}
