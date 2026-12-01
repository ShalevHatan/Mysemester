import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { Tag } from '@/components/ui/Tag';
import { daysUntilText, examLabel } from '@/domain/course-summary';
import { formatDue } from '@/domain/format-due';
import { daysBetween, jerusalemDay } from '@/domain/jerusalem-day';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'מבחנים' };

async function Exams() {
  await connection();
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const [exams, courses] = await Promise.all([
    supabase.from('exams').select('id, course_id, kind, moed, starts_at, location, registered, missing_since').order('starts_at', { ascending: true }),
    supabase.from('courses').select('id, name, color').is('archived_at', null),
  ]);
  if (exams.error || courses.error) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו לטעון את המבחנים. נסה לרענן את הדף.
      </p>
    );
  }
  const today = jerusalemDay(new Date());
  const byId = new Map((courses.data ?? []).map((c) => [c.id, c]));
  const all = exams.data ?? [];
  const upcoming = all.filter((e) => jerusalemDay(e.starts_at) >= today);
  const past = all.filter((e) => jerusalemDay(e.starts_at) < today).reverse();

  if (all.length === 0) {
    return (
      <p className="text-text-muted">
        אין מבחנים. הם מגיעים מהידיעון:{' '}
        <Link href="/settings/sources" className="font-medium text-accent underline underline-offset-4">
          חבר את הידיעון
        </Link>
        .
      </p>
    );
  }

  const row = (e: (typeof all)[number], showDays: boolean) => {
    const c = byId.get(e.course_id);
    return (
      <li key={e.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
        <div className="flex min-w-0 items-start gap-3">
          <span aria-hidden="true" className="mt-1.5 inline-block size-3 shrink-0 rounded-full" style={{ backgroundColor: c?.color }} />
          <div className="flex flex-col">
            {c ? (
              <Link href={`/courses/${c.id}`} className="font-medium underline decoration-separator decoration-2 underline-offset-4 hover:decoration-current">
                <bdi>{c.name}</bdi>
              </Link>
            ) : null}
            <span>{examLabel(e)}</span>
            <span className="text-sm tabular-nums text-text-muted">
              {formatDue(e.starts_at)} · {e.location ?? 'מיקום טרם נקבע'}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showDays ? <span className="font-medium tabular-nums">{daysUntilText(daysBetween(today, jerusalemDay(e.starts_at)))}</span> : null}
          {e.registered === false ? <Tag tone="warning">לא רשום</Tag> : null}
          {e.missing_since ? <Tag>לא הופיע בייצוא האחרון</Tag> : null}
        </div>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="upcoming-exams" className="material flex flex-col gap-2 p-5 md:p-6">
        <h2 id="upcoming-exams" className="text-card">
          מבחנים קרובים <span className="tabular-nums text-text-muted">{upcoming.length}</span>
        </h2>
        {upcoming.length === 0 ? <p className="text-text-muted">אין מבחן קרוב ידוע.</p> : <ul className="divide-y divide-separator">{upcoming.map((e) => row(e, true))}</ul>}
      </section>
      {past.length > 0 ? (
        <details className="material p-5 md:p-6">
          <summary className="pressable inline-flex min-h-11 cursor-pointer items-center font-medium text-accent">מבחנים שעברו ({past.length})</summary>
          <ul className="divide-y divide-separator">{past.map((e) => row(e, false))}</ul>
        </details>
      ) : null}
    </div>
  );
}

export default function ExamsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-page">מבחנים</h1>
      <Suspense
        fallback={
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        }
      >
        <Exams />
      </Suspense>
    </div>
  );
}
