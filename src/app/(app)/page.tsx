import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense, type ReactNode } from 'react';
import { CoursesTable, type CourseRow } from '@/components/home/CoursesTable';
import { Onboarding } from '@/components/home/Onboarding';
import { AccessLostBanner } from '@/components/home/AccessLostBanner';
import { QuickAddButtons } from '@/components/home/QuickAdd';
import { isAccessLost } from '@/lib/sync/error-messages';
import { PreConnectionBanner } from '@/components/home/PreConnectionBanner';
import { currentTermLabel, PageHeader, TASKS_ANCHOR } from '@/components/home/PageHeader';
import { TasksCard } from '@/components/home/TasksCard';
import { WeekPlanCard } from '@/components/home/WeekPlanCard';
import { weekDays } from '@/domain/calendar';
import { calendarWeek, studyTargets } from '@/domain/calendar-view';
import { loadCalendarInput } from '@/server/calendar/load-week';
import { homeGroups, type HomeItem } from '@/domain/assignment-status';
import { courseState, nextDue } from '@/domain/course-state';
import { formatDue } from '@/domain/format-due';
import { daysBetween, jerusalemDay, weekStart } from '@/domain/jerusalem-day';
import { practiceLog } from '@/domain/practice-log';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';

/**
 * One of the page's main areas, entering with its stagger delay (first render only). The delay
 * is a class (e.g. `[--enter-delay:40ms]`) so it can change with the breakpoint.
 */
function Area({ delay, id, className = '', children }: { delay: string; id?: string; className?: string; children: ReactNode }) {
  return (
    <div id={id} className={`home-enter ${delay} ${className}`}>
      {children}
    </div>
  );
}

/** Within this many days the courses table filter "מבחן בחודש הקרוב" holds the exam's course. */
const EXAM_MONTH_DAYS = 30;

/** Everything the home shows, read through the student's RLS client at request time. */
async function loadHome() {
  await connection();
  const claims = await requireUser();
  const now = Date.now();
  const supabase = await createSupabaseServerClient();
  // Exams feed only the courses table's "מבחן בחודש הקרוב" filter: a day of slack on each side.
  const DAY_MS = 24 * 60 * 60 * 1000;
  const range = { from: new Date(now - DAY_MS).toISOString(), to: new Date(now + (EXAM_MONTH_DAYS + 1) * DAY_MS).toISOString() };
  const today = jerusalemDay(new Date(now));
  // Done items stay listed under "הושלמו" from the start of this week (by due date or by when
  // they were marked), so the count is about this week and not the whole semester. Sunday 00:00
  // UTC less 3 hours is at or before Sunday 00:00 in Jerusalem in both summer and winter time.
  const sinceWeek = new Date(Date.parse(`${weekStart(today)}T00:00:00Z`) - 3 * 60 * 60 * 1000).toISOString();

  const firstSource = (kind: 'moodle' | 'yedion') =>
    supabase
      .from('calendar_sources')
      .select('last_success_at, last_error_code, created_at')
      .eq('kind', kind)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
  const days = weekDays(today);
  const [moodle, yedion, courses, items, exams, terms, sheets, plan, profile] = await Promise.all([
    firstSource('moodle'),
    firstSource('yedion'),
    supabase.from('courses').select('id, name, code, color, moodle_url').is('archived_at', null).order('name'),
    supabase
      .from('assignments')
      .select(
        'id, course_id, title, kind, due_at, due_has_time, status, pre_connection, missing_since, source, is_manual_date, removed_at, moodle_url, first_seen_at, seen_at, previous_due_at, due_changed_at, topic',
      )
      .is('removed_at', null)
      .neq('kind', 'quiz_open')
      .or(`status.in.(not_started,in_progress),due_at.gte."${sinceWeek}",done_at.gte."${sinceWeek}"`)
      .order('due_at', { ascending: true }),
    supabase
      .from('exams')
      .select('course_id, starts_at')
      .gte('starts_at', range.from)
      .lte('starts_at', range.to)
      .order('starts_at', { ascending: true }),
    // Latest first, so overlapping terms resolve to the newest one, every time.
    supabase
      .from('terms')
      .select('label, starts_on, ends_on')
      .lte('starts_on', today)
      .gte('ends_on', today)
      .order('starts_on', { ascending: false }),
    supabase
      .from('practice_sheets')
      .select('id, course_id, label, topic, done_at, available_from, sort, created_at')
      .order('sort', { ascending: true })
      .order('created_at', { ascending: true }),
    // This week's plan, for "על מה אני עובד השבוע".
    loadCalendarInput(supabase, days[0], days[6]),
    // Whether the student has been through (or skipped) the first sign-in guide.
    supabase.from('profiles').select('welcome_seen_at').maybeSingle(),
  ]);
  // A first sign-in with nothing connected goes to the guide. Never a demo account, never when
  // anything failed to load (the guide is a help, not a gate).
  const welcomePending =
    claims.is_anonymous !== true && !profile.error && profile.data !== null && profile.data.welcome_seen_at === null;
  const week = plan.failed ? null : calendarWeek(plan.input, days, today);
  // What "+ זמן לימוד" can be planned for; with the plan unread, the courses alone.
  const targets = studyTargets(plan.failed ? { courses: plan.input.courses, assignments: [] } : plan.input, today);
  return { now, today, moodle, yedion, courses, items, exams, terms, sheets, week, planFailed: plan.failed, targets, welcomePending };
}

async function Home() {
  const { now, today: todayDay, moodle, yedion, courses, items, exams, terms, sheets, week, planFailed, targets, welcomePending } = await loadHome();

  const itemsFailed = Boolean(moodle.error || courses.error || items.error);
  const groups = itemsFailed ? null : homeGroups(items.data ?? [], now);
  const header = (
    <PageHeader
      termLabel={currentTermLabel(terms.data ?? [], now)}
      action={courses.error ? null : <QuickAddButtons courses={(courses.data ?? []).map((c) => ({ id: c.id, name: c.name }))} targets={targets} today={todayDay} />}
    />
  );

  // No source and nothing synced: the first steps instead of empty cards.
  if (!itemsFailed && !yedion.error && !moodle.data && !yedion.data && (items.data ?? []).length === 0) {
    if (welcomePending) redirect('/welcome');
    return (
      <div className="flex flex-col gap-6">
        <Area delay="[--enter-delay:0ms]">{header}</Area>
        <Area delay="[--enter-delay:40ms]">
          <Onboarding />
        </Area>
      </div>
    );
  }

  const source = (row: { last_success_at: string | null; last_error_code: string | null } | null) =>
    row ? { lastSuccessAt: row.last_success_at, lastErrorCode: row.last_error_code } : null;

  const today = jerusalemDay(new Date(now));
  const rows: CourseRow[] = (courses.data ?? []).map((course) => {
    const courseItems = (items.data ?? []).filter((i) => i.course_id === course.id) as HomeItem[];
    const courseSheets = (sheets.data ?? []).filter((s) => s.course_id === course.id);
    const next = nextDue(courseItems);
    return {
      id: course.id,
      name: course.name,
      code: course.code,
      color: course.color,
      state: courseState({ items: courseItems, now }),
      next: next ? { title: next.title, due: formatDue(next.due_at, next.due_has_time), overdue: Date.parse(next.due_at) < now } : null,
      sheets: practiceLog(courseSheets).map((s) => ({ id: s.id, label: s.label, topic: s.topic, doneAt: s.done_at })),
      examThisMonth: (exams.data ?? []).some((e) => {
        if (e.course_id !== course.id) return false;
        const d = daysBetween(today, jerusalemDay(e.starts_at));
        return d >= 0 && d <= EXAM_MONTH_DAYS;
      }),
    };
  });
  const preCount = groups?.preConnection.length ?? 0;

  // The week leads at every size: the header, then the tasks, then the week's study plan.
  // Desktops put the plan (and the pre-connection note) in a side column that stays in view
  // beside the long tasks column.
  return (
    <div className="flex flex-col gap-6">
      <Area delay="[--enter-delay:0ms]" className="flex flex-col gap-3">
        {header}
        {isAccessLost(moodle.data?.last_error_code) ? <AccessLostBanner /> : null}
      </Area>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <Area id={TASKS_ANCHOR} delay="[--enter-delay:40ms]" className="scroll-mt-4">
          <TasksCard
            items={items.data ?? []}
            courses={courses.data ?? []}
            source={source(moodle.data)}
            connectedAt={moodle.data?.created_at ?? null}
            loadFailed={itemsFailed}
            now={now}
          />
        </Area>
        <Area delay="[--enter-delay:70ms]" className="flex flex-col gap-3 lg:sticky lg:top-4">
          <WeekPlanCard week={week} today={todayDay} loadFailed={planFailed} />
          {preCount > 0 ? (
            <div className="hidden lg:block">
              <PreConnectionBanner count={preCount} />
            </div>
          ) : null}
        </Area>
      </div>
      {!courses.error && rows.length > 0 ? (
        <Area delay="[--enter-delay:90ms]">
          <CoursesTable rows={rows} />
        </Area>
      ) : null}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-6">
          <PageHeader termLabel={null} />
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        </div>
      }
    >
      <Home />
    </Suspense>
  );
}
