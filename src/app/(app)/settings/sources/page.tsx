import { connection } from 'next/server';
import { Suspense } from 'react';
import { ConnectForm } from '@/components/sources/ConnectForm';
import { MoodleSourceCard } from '@/components/sources/MoodleSourceCard';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';

// Applies to the Server Actions used on this page: connect and refresh run a sync.
export const maxDuration = 300;

const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

function isStale(lastSuccessAt: string | null, lastErrorCode: string | null): boolean {
  return lastErrorCode !== null || !lastSuccessAt || Date.now() - Date.parse(lastSuccessAt) > STALE_AFTER_MS;
}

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
    .select('id, url_host, last_success_at, last_error_code')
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

  let emptyExport = false;
  if (source.last_success_at) {
    const { count } = await supabase
      .from('assignments')
      .select('id', { count: 'exact', head: true })
      .eq('source', 'moodle');
    emptyExport = count === 0;
  }

  return (
    <MoodleSourceCard
      source={{
        id: source.id,
        urlHost: source.url_host,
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
    <div className="flex max-w-prose flex-col gap-6">
      <h1 className="text-2xl font-semibold">מקורות</h1>
      <Suspense fallback={<p role="status" className="text-text-muted">טוען…</p>}>
        <Sources />
      </Suspense>
    </div>
  );
}
