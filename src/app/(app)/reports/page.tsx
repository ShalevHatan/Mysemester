import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ReportMeta } from '@/components/reports/ReportMeta';
import { PracticeList } from '@/components/reports/PracticeList';
import { PrintButton } from '@/components/reports/ReportParts';
import { formatHours } from '@/domain/calendar';
import { formatDue } from '@/domain/format-due';
import { practiceText, termTotals } from '@/domain/reports';
import { requireUser } from '@/server/auth/require-user';
import { loadReports } from '@/server/reports/load';
import { createSupabaseServerClient } from '@/server/supabase/server';

export const metadata: Metadata = { title: 'דוחות' };

type Search = Promise<{ [key: string]: string | string[] | undefined }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Report({ searchParams }: { searchParams: Search }) {
  await connection();
  await requireUser();
  const raw = (await searchParams).term;
  const supabase = await createSupabaseServerClient();
  // The chosen semester: from the URL, else the newest one.
  const terms = await supabase.from('terms').select('id').order('starts_on', { ascending: false }).limit(1);
  const term = typeof raw === 'string' && (raw === 'none' || UUID.test(raw)) ? raw : (terms.data?.[0]?.id ?? 'none');
  const data = await loadReports(supabase, { termId: term });
  if (!data) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו להפיק את הדוח. נסה לרענן את הדף.
      </p>
    );
  }
  const totals = termTotals(data.reports);
  const termLabel = term === 'none' ? 'ללא סמסטר' : (data.terms.find((t) => t.id === term)?.label ?? 'סמסטר');

  return (
    <div className="flex flex-col gap-5">
      <form method="get" className="flex flex-wrap items-end gap-3 print:hidden">
        <label className="flex flex-col gap-1 text-sm font-medium">
          סמסטר
          <select name="term" defaultValue={term} className="min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal on-light">
            {data.terms.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
            <option value="none">ללא סמסטר</option>
          </select>
        </label>
        <button type="submit" className="pressable min-h-11 rounded-[10px] border border-separator bg-white px-4 font-medium on-light">
          הצג
        </button>
        <PrintButton />
      </form>

      <section aria-labelledby="term-report" className="material flex flex-col gap-4 p-5 md:p-6 print:border-0 print:bg-white print:p-0 print:shadow-none">
        <div className="flex flex-col gap-1">
          <h2 id="term-report" className="text-card">
            דוח מסכם: <bdi>{termLabel}</bdi>
          </h2>
          <ReportMeta generatedAt={data.generatedAt} sources={data.sources} />
        </div>

        <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">תרגולים שנעשו</dt>
            <dd className="text-card tabular-nums">{totals.practice}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">מטלות פתוחות</dt>
            <dd className="text-card tabular-nums">{totals.openItems}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">שעבר מועדן ועדיין פתוחות</dt>
            <dd className="text-card tabular-nums">{totals.overdueOpen}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-text-muted">שעות למידה שתוכננו</dt>
            <dd className="text-card tabular-nums">{formatHours(totals.plannedMinutes)}</dd>
          </div>
        </dl>

        {data.reports.length === 0 ? (
          <p className="text-text-muted">אין קורסים בסמסטר הזה.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-start text-sm">
              <caption className="sr-only">שורה לכל קורס</caption>
              <thead className="border-b border-separator text-text-muted">
                <tr>
                  <th scope="col" className="py-2 pe-3 text-start font-medium">קורס</th>
                  <th scope="col" className="py-2 pe-3 text-start font-medium">פתוחות</th>
                  <th scope="col" className="py-2 pe-3 text-start font-medium">באיחור</th>
                  <th scope="col" className="py-2 pe-3 text-start font-medium">תרגולים</th>
                  <th scope="col" className="py-2 pe-3 text-start font-medium">תוכנן</th>
                  <th scope="col" className="py-2 pe-3 text-start font-medium">הדדליין הבא</th>
                  <th scope="col" className="py-2 text-start font-medium">לקראת מבחן</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-separator">
                {data.reports.map((r) => (
                  <tr key={r.courseId}>
                    <th scope="row" className="py-2 pe-3 text-start font-medium">
                      <Link href={`/reports/${r.courseId}`} className="underline decoration-separator decoration-2 underline-offset-4 print:no-underline">
                        <bdi>{r.name}</bdi>
                      </Link>
                    </th>
                    <td className="py-2 pe-3 tabular-nums">{r.byStatus.not_started + r.byStatus.in_progress}</td>
                    <td className={`py-2 pe-3 tabular-nums ${r.overdueOpen.length ? 'font-medium text-danger' : ''}`}>{r.overdueOpen.length}</td>
                    <td className="py-2 pe-3 align-top">
                      <span className="tabular-nums">{practiceText(r.sheetsDone)}</span>
                      <PracticeList practice={r.practice} />
                    </td>
                    <td className="py-2 pe-3 tabular-nums">{formatHours(r.plannedMinutes)}</td>
                    <td className="py-2 pe-3">{r.nextDeadline ? <span className="tabular-nums">{formatDue(r.nextDeadline.dueAt, r.nextDeadline.dueHasTime)}</span> : '—'}</td>
                    <td className="py-2">{r.examLine}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default function ReportsPage(props: { searchParams: Search }) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-page">דוחות</h1>
      <Suspense
        fallback={
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        }
      >
        <Report searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}
