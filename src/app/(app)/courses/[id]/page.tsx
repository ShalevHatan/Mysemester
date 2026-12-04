import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { CourseLink, MarkNextDone } from '@/components/courses/CourseRecordParts';
import { CourseTasks, type TaskRow } from '@/components/courses/CourseTasks';
import { PracticeLog } from '@/components/courses/PracticeLog';
import { ActivityList, NOTES_ANCHOR, NotesPanel, WriteNoteButton } from '@/components/courses/NotesActivity';
import { itemMoodleUrl } from '@/components/home/TaskRow';
import { Tag, type TagTone } from '@/components/ui/Tag';
import type { CourseState } from '@/domain/course-state';
import { courseSummaries, daysUntilText, examLabel } from '@/domain/course-summary';
import { courseTasks } from '@/domain/course-tasks';
import { formatDue } from '@/domain/format-due';
import { daysBetween, jerusalemDay } from '@/domain/jerusalem-day';
import { practiceLog } from '@/domain/practice-log';
import { requireUser } from '@/server/auth/require-user';
import { loadCourseSummaryInput } from '@/server/courses/load-courses';
import { createSupabaseServerClient } from '@/server/supabase/server';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'רשומת קורס' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_TONE: Record<CourseState, TagTone> = { 'דורש תשומת לב': 'danger', בקצב: 'neutral' };

type Params = Promise<{ id: string }>;

/** How many activity rows show before "כל הפעילות". */
const ACTIVITY_SHOWN = 8;
/** The tasks cube: reminders link here (`/courses/<id>#tasks`). */
const TASKS_ANCHOR = 'tasks';

async function Record({ params }: { params: Params }) {
  await connection();
  await requireUser();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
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
  const nextItem = summary.next ? input.items.find((i) => i.id === summary.next!.id) ?? null : null;
  const upcomingExams = input.exams
    .filter((e) => jerusalemDay(e.starts_at) >= today)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const [nextExam, ...laterExams] = upcomingExams;
  const taskCourse = { id: course.id, name: course.name, color: course.color, moodle_url: course.moodle_url };

  const tasks = courseTasks(input.items, now);
  const toRow = (t: (typeof tasks.open)[number]): TaskRow => ({
    type: t.type,
    id: t.id,
    title: t.item.title,
    url: itemMoodleUrl(t.item, taskCourse),
    due: `${formatDue(t.item.due_at, t.item.due_has_time)}${t.item.is_manual_date ? ' · מועד ידני' : ' · לפי Moodle'}`,
    status: t.status,
    targetDate: (t.item as { target_date?: string | null }).target_date ?? null,
  });
  const practice = practiceLog(input.sheets).map((s) => {
    const [, m, d] = jerusalemDay(s.done_at).split('-').map(Number);
    return { id: s.id, label: s.label, topic: s.topic ?? null, date: `${d}.${m}` };
  });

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

      <dl className="material grid grid-cols-2 gap-4 p-5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 flex flex-col gap-1 md:col-span-1">
          <dt className="text-sm text-text-muted">ימים למבחן</dt>
          {nextExam ? (
            <dd className="flex flex-col gap-0.5">
              <span className="text-card tabular-nums">{daysUntilText(daysBetween(today, jerusalemDay(nextExam.starts_at)))}</span>
              <span className="tabular-nums">
                {examLabel(nextExam)} · {formatDue(nextExam.starts_at)}
              </span>
              <span className="text-sm text-text-muted">
                <bdi>{nextExam.location ?? 'מיקום טרם נקבע'}</bdi>
              </span>
              {laterExams.map((e) => (
                <span key={e.id} className="text-sm tabular-nums text-text-muted">
                  {examLabel(e)} · {formatDue(e.starts_at)} · <bdi>{e.location ?? 'מיקום טרם נקבע'}</bdi>
                </span>
              ))}
            </dd>
          ) : (
            <dd className="font-medium">אין מועד מבחן קרוב ידוע</dd>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-text-muted">משימות</dt>
          <dd className="text-card tabular-nums">{tasks.counts.all}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-text-muted">תרגולים שנעשו</dt>
          <dd className="text-card tabular-nums">{summary.practiceCount}</dd>
        </div>
      </dl>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <div className="flex flex-col gap-4">
          <section id={TASKS_ANCHOR} aria-labelledby="tasks-heading" className="material flex scroll-mt-4 flex-col gap-3 p-5 max-lg:p-4">
            <h2 id="tasks-heading" className="text-card">
              משימות
            </h2>
            <CourseTasks open={tasks.open.map(toRow)} done={tasks.done.map(toRow)} />
          </section>
          <section id="practice" aria-labelledby="practice-heading" className="material flex scroll-mt-4 flex-col gap-3 p-5 max-lg:p-4">
            <h2 id="practice-heading" className="text-card">
              מעקב תרגולים שנעשו
            </h2>
            <PracticeLog courseId={course.id} entries={practice} />
          </section>
        </div>
        <div className="flex flex-col gap-4">
          <section id={NOTES_ANCHOR} aria-labelledby="notes-heading" className="material flex scroll-mt-4 flex-col gap-3 p-5 max-lg:p-4">
            <h2 id="notes-heading" className="text-card">
              הערות
            </h2>
            <NotesPanel courseId={course.id} notes={notes.data ?? []} />
          </section>
          <section aria-labelledby="activity-heading" className="material flex flex-col gap-1 p-5 max-lg:p-4">
            <h2 id="activity-heading" className="text-card">
              פעילות
            </h2>
            <ActivityList rows={activity.data ?? []} limit={ACTIVITY_SHOWN} />
          </section>
        </div>
      </div>
    </div>
  );
}

export default function CourseRecordPage(props: { params: Params }) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-text-muted">
          טוען…
        </p>
      }
    >
      <Record params={props.params} />
    </Suspense>
  );
}
