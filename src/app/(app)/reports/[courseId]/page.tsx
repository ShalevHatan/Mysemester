import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ReportMeta } from '@/components/reports/ReportMeta';
import { PracticeList } from '@/components/reports/PracticeList';
import { PrintButton } from '@/components/reports/ReportParts';
import { formatHours } from '@/domain/calendar';
import { daysUntilText } from '@/domain/course-summary';
import { formatDue } from '@/domain/format-due';
import { practiceText } from '@/domain/reports';
import { requireUser } from '@/server/auth/require-user';
import { loadReports } from '@/server/reports/load';
import { createSupabaseServerClient } from '@/server/supabase/server';
import { isUuid } from '@/domain/uuid';

export const metadata: Metadata = { title: 'דוח קורס' };

type Params = Promise<{ courseId: string }>;

/** One course's report, or an error line when it could not be made. */
async function CourseReportView({ params }: { params: Params }) {
  await requireUser();
  const { courseId } = await params;
  if (!isUuid(courseId)) notFound();
  const supabase = await createSupabaseServerClient();
  const data = await loadReports(supabase, { courseId });
  if (!data) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו להפיק את הדוח. נסה לרענן את הדף.
      </p>
    );
  }
  const r = data.reports[0];
  if (!r) notFound();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/courses/${r.courseId}`} className="inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4">
          חזרה לקורס
        </Link>
        <PrintButton />
      </div>
      <section aria-labelledby="course-report" className="material flex flex-col gap-4 p-5 md:p-6 print:border-0 print:bg-white print:p-0 print:shadow-none">
        <div className="flex flex-col gap-1">
          <h2 id="course-report" className="text-card">
            דוח קורס: <bdi>{r.name}</bdi>
            {r.code ? <span className="tabular-nums text-text-muted"> {r.code}</span> : null}
          </h2>
          <ReportMeta generatedAt={data.generatedAt} sources={data.sources} />
        </div>
        <p className="text-card">{r.examLine}</p>
        <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">לא התחלתי</dt>
            <dd className="tabular-nums">{r.byStatus.not_started}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">בעבודה</dt>
            <dd className="tabular-nums">{r.byStatus.in_progress}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">סומנו כהושלמו</dt>
            <dd className="tabular-nums">{r.byStatus.done}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">תרגולים שנעשו</dt>
            <dd className="flex flex-col gap-1">
              <span className="tabular-nums">{practiceText(r.sheetsDone)}</span>
              <PracticeList practice={r.practice} />
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">שעות למידה שתוכננו</dt>
            <dd className="tabular-nums">{formatHours(r.plannedMinutes)}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">שעות שנלמדו</dt>
            <dd className="tabular-nums">{formatHours(r.learnedMinutes)}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">הדדליין הבא</dt>
            <dd>{r.nextDeadline ? <><bdi>{r.nextDeadline.title}</bdi> · <span className="tabular-nums">{formatDue(r.nextDeadline.dueAt, r.nextDeadline.dueHasTime)}</span></> : 'אין'}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">המבחן הבא</dt>
            <dd>{r.nextExam ? `${r.nextExam.label} · ${formatDue(r.nextExam.startsAt)} · ${daysUntilText(r.nextExam.days)}` : 'אין מועד מבחן קרוב ידוע'}</dd>
          </div>
        </dl>
        <div className="flex flex-col gap-1">
          <h3 className="font-semibold">שעבר מועדן ועדיין פתוחות</h3>
          {r.overdueOpen.length === 0 ? (
            <p className="text-text-muted">אין.</p>
          ) : (
            <ul className="list-disc ps-5">
              {r.overdueOpen.map((o) => (
                <li key={o.id}>
                  <bdi>{o.title}</bdi> · <span className="tabular-nums">{formatDue(o.dueAt, o.dueHasTime)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

export default function CourseReportPage(props: { params: Params }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-page print:hidden">דוח קורס</h1>
      <Suspense
        fallback={
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        }
      >
        <CourseReportView params={props.params} />
      </Suspense>
    </div>
  );
}
