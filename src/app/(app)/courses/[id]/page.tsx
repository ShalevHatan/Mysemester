import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { setItemTarget } from '@/app/(app)/actions';
import { CourseLink, MarkNextDone, SheetsPanel, Tabs, TargetField } from '@/components/courses/CourseRecordParts';
import { ActivityList, NotesPanel, WriteNoteButton } from '@/components/courses/NotesActivity';
import { itemMoodleUrl } from '@/components/home/TaskRow';
import { Tag, type TagTone } from '@/components/ui/Tag';
import { displayStatus, isDone } from '@/domain/assignment-status';
import type { CourseState } from '@/domain/course-state';
import { courseSummaries, daysUntilText, examLabel } from '@/domain/course-summary';
import { formatDue } from '@/domain/format-due';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { requireUser } from '@/server/auth/require-user';
import { loadCourseSummaryInput } from '@/server/courses/load-courses';
import { createSupabaseServerClient } from '@/server/supabase/server';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'רשומת קורס' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_TONE: Record<CourseState, TagTone> = { 'דורש תשומת לב': 'danger', 'מאחור בתרגולים': 'warning', בקצב: 'neutral' };

type Params = Promise<{ id: string }>;
type Search = Promise<{ [key: string]: string | string[] | undefined }>;

async function Record({ params, searchParams }: { params: Params; searchParams: Search }) {
  await connection();
  await requireUser();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const tab = (await searchParams).tab;
  const supabase = await createSupabaseServerClient();
  const [{ input, failed, now }, notes, activity] = await Promise.all([
    loadCourseSummaryInput(supabase, id),
    supabase.from('notes').select('id, body, created_at, updated_at').eq('course_id', id).order('created_at', { ascending: false }),
    supabase
      .from('activity_log')
      .select('id, course_id, kind, actor, title, details, created_at')
      .eq('course_id', id)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);
  if (failed || notes.error || activity.error) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו לטעון את הקורס. נסה לרענן את הדף.
      </p>
    );
  }
  const summary = courseSummaries(input, now)[0];
  if (!summary) notFound();

  const today = jerusalemDay(new Date(now));
  const course = input.courses[0];
  const items = input.items.filter((i) => i.kind !== 'quiz_open');
  const open = items.filter((i) => !isDone(i) && !i.pre_connection);
  const done = items.filter((i) => isDone(i));
  const nextItem = summary.next ? input.items.find((i) => i.id === summary.next!.id) ?? null : null;
  const upcomingExams = input.exams.filter((e) => jerusalemDay(e.starts_at) >= today);
  const pastExams = input.exams.filter((e) => jerusalemDay(e.starts_at) < today);
  const taskCourse = { id: course.id, name: course.name, color: course.color, moodle_url: course.moodle_url };

  const itemRow = (i: (typeof items)[number]) => {
    const url = itemMoodleUrl(i, taskCourse);
    const status = displayStatus(i, now);
    return (
      <li key={i.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
        <span className="flex min-w-0 flex-col">
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" className="font-medium underline decoration-separator decoration-2 underline-offset-4 hover:decoration-current">
              <bdi>{i.title}</bdi>
              <span className="sr-only"> (נפתח ב־Moodle בחלון חדש)</span>
            </a>
          ) : (
            <bdi className="font-medium">{i.title}</bdi>
          )}
          <span className="text-sm tabular-nums text-text-muted">
            {i.kind === 'quiz_close' ? 'בוחן · ' : ''}
            {formatDue(i.due_at)}
            {i.is_manual_date ? ' · מועד ידני' : ' · לפי Moodle'}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {!isDone(i) ? (
            <TargetField
              label={i.title}
              value={(i as { target_date?: string | null }).target_date ?? null}
              onSave={setItemTarget.bind(null, i.id)}
            />
          ) : null}
          <Tag tone={status === 'עבר המועד, לא סומנה' ? 'danger' : status === 'בעבודה' ? 'accent' : 'neutral'}>{status}</Tag>
        </span>
      </li>
    );
  };

  const examRow = (e: (typeof input.exams)[number]) => (
    <li key={e.id} className="flex flex-col py-2">
      <span className="font-medium">{examLabel(e)}</span>
      <span className="text-sm tabular-nums text-text-muted">
        {formatDue(e.starts_at)} · {e.location ?? 'מיקום טרם נקבע'}
      </span>
    </li>
  );

  const workPanel = (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="open-heading" className="flex flex-col gap-1">
        <h2 id="open-heading" className="text-card">
          מטלות פתוחות <span className="tabular-nums text-text-muted">{open.length}</span>
        </h2>
        {open.length === 0 ? <p className="text-text-muted">אין מטלות פתוחות.</p> : <ul className="divide-y divide-separator">{open.map(itemRow)}</ul>}
      </section>
      <section aria-labelledby="exams-heading" className="flex flex-col gap-1">
        <h2 id="exams-heading" className="text-card">
          מבחנים
        </h2>
        {upcomingExams.length === 0 ? <p className="text-text-muted">אין מבחן קרוב ידוע.</p> : <ul className="divide-y divide-separator">{upcomingExams.map(examRow)}</ul>}
        {pastExams.length > 0 ? (
          <details className="mt-1">
            <summary className="pressable inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">מבחנים שעברו ({pastExams.length})</summary>
            <ul className="divide-y divide-separator">{pastExams.map(examRow)}</ul>
          </details>
        ) : null}
      </section>
      {done.length > 0 ? (
        <details>
          <summary className="pressable inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">הושלמו ({done.length})</summary>
          <ul className="divide-y divide-separator">{done.map(itemRow)}</ul>
        </details>
      ) : null}
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="פירורי לחם" className="text-sm">
        <Link href="/courses" className="font-medium text-accent underline underline-offset-4">
          קורסים
        </Link>
        <span aria-hidden="true" className="text-text-muted">
          {' '}
          ›{' '}
        </span>
        <bdi aria-current="page">{course.name}</bdi>
      </nav>

      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span aria-hidden="true" className="inline-block size-4 rounded-full" style={{ backgroundColor: course.color }} />
          <h1 className="text-page">
            <bdi>{course.name}</bdi>
          </h1>
          {course.code ? <span className="tabular-nums text-text-muted">{course.code}</span> : null}
          <Tag tone={STATE_TONE[summary.state]}>{summary.state}</Tag>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <CourseLink courseId={course.id} url={course.moodle_url} />
          <MarkNextDone item={nextItem ? { id: nextItem.id, title: nextItem.title, status: nextItem.status } : null} />
          <WriteNoteButton />
          <Link href={`/reports/${course.id}`} className="inline-flex min-h-11 items-center px-2 font-medium text-accent underline underline-offset-4">
            הפק דוח קורס
          </Link>
        </div>
      </header>

      <dl className="material grid grid-cols-2 gap-4 p-5 md:grid-cols-4">
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-text-muted">המבחן הבא</dt>
          <dd className="font-medium">{summary.exam ? summary.exam.label : 'אין מועד מבחן קרוב ידוע'}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-text-muted">ימים למבחן</dt>
          <dd className="font-medium tabular-nums">{summary.exam ? daysUntilText(summary.exam.days) : '—'}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-text-muted">מטלות פתוחות</dt>
          <dd className="font-medium tabular-nums">{summary.openCount}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-text-muted">תרגולים</dt>
          <dd className="font-medium tabular-nums">
            {summary.sheetsTotal === 0 ? 'טרם הוזנו' : `${summary.sheetsDone}/${summary.sheetsTotal} סגורים`}
          </dd>
        </div>
      </dl>

      <Tabs
        label="רשומת הקורס"
        initial={typeof tab === 'string' ? tab : 'work'}
        tabs={[
          { key: 'activity', label: 'פעילות', panel: <ActivityList rows={activity.data ?? []} /> },
          { key: 'work', label: 'מטלות ומבחנים', panel: workPanel },
          {
            key: 'sheets',
            label: 'תרגולים',
            panel: (
              <SheetsPanel
                courseId={course.id}
                sheets={input.sheets.map((s) => ({ id: s.id, label: s.label, topic: s.topic ?? null, done: s.done_at !== null, targetDate: (s as { target_date?: string | null }).target_date ?? null }))}
              />
            ),
          },
          { key: 'notes', label: 'הערות', panel: <NotesPanel courseId={course.id} notes={notes.data ?? []} /> },
        ]}
      />
    </div>
  );
}

export default function CourseRecordPage(props: { params: Params; searchParams: Search }) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-text-muted">
          טוען…
        </p>
      }
    >
      <Record params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
