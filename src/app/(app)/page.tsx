import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { AccessLostBanner } from '@/components/home/AccessLostBanner';
import { CourseMatchBanner } from '@/components/home/CourseMatchBanner';
import { CoursesTable } from '@/components/home/CoursesTable';
import { Onboarding } from '@/components/home/Onboarding';
import { PageHeader, TASKS_ANCHOR } from '@/components/home/PageHeader';
import { PreConnectionBanner } from '@/components/home/PreConnectionBanner';
import { QuickAddButtons } from '@/components/home/QuickAdd';
import { TasksCard } from '@/components/home/TasksCard';
import { WeekPlanCard } from '@/components/home/WeekPlanCard';
import { homeView } from '@/domain/home';
import { requireUser } from '@/server/auth/require-user';
import { loadCourseMatches } from '@/server/sources/course-matches';
import { loadHomeInput } from '@/server/home/load';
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

/** The request's time, read once: the queries and the view use the same instant. */
async function loadView() {
  const claims = await requireUser();
  const now = Date.now();
  const supabase = await createSupabaseServerClient();
  const [input, matches] = await Promise.all([
    loadHomeInput(supabase, { now, isDemo: claims.is_anonymous === true }),
    // Only the courses the student is asked about; the folded-away ones join on their own.
    loadCourseMatches(supabase),
  ]);
  return { view: homeView(input, now), now, matchCount: matches.pending.length };
}

/**
 * "השבוע שלי". What is read lives in src/server/home/load.ts and every decision about what to
 * show in src/domain/home.ts (homeView); this component only draws the view.
 */
async function Home() {
  const { view, now, matchCount } = await loadView();

  // A first sign-in with nothing connected goes to the guide.
  if (view.mode === 'guide') redirect('/welcome');

  const { quickAdd } = view.header;
  const header = (
    <PageHeader
      termLabel={view.header.termLabel}
      action={quickAdd ? <QuickAddButtons courses={quickAdd.courses} targets={quickAdd.targets} today={view.today} /> : null}
    />
  );

  // No source and nothing synced: the first steps instead of empty cards.
  if (view.mode === 'first-steps') {
    return (
      <div className="flex flex-col gap-6">
        <Area delay="[--enter-delay:0ms]">{header}</Area>
        <Area delay="[--enter-delay:40ms]">
          <Onboarding />
        </Area>
      </div>
    );
  }

  const { tasks } = view;

  // The week leads at every size: the header, then the tasks, then the week's study plan, then the
  // courses. Desktops put the plan (and the pre-connection note) in a side column that spans both
  // rows and stays in view, so a long week never pushes the courses down under the tasks.
  return (
    <div className="flex flex-col gap-6">
      <Area delay="[--enter-delay:0ms]" className="flex flex-col gap-3">
        {header}
        {tasks.source?.accessLost ? <AccessLostBanner /> : null}
        {matchCount > 0 ? <CourseMatchBanner count={matchCount} /> : null}
      </Area>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <Area id={TASKS_ANCHOR} delay="[--enter-delay:40ms]" className="scroll-mt-4">
          <TasksCard
            items={tasks.items}
            courses={tasks.courses}
            source={tasks.source}
            connectedAt={tasks.connectedAt}
            demo={tasks.demo}
            loadFailed={tasks.loadFailed}
            now={now}
          />
        </Area>
        <Area delay="[--enter-delay:70ms]" className="flex flex-col gap-3 lg:sticky lg:top-4 lg:row-span-2">
          <WeekPlanCard week={view.week} today={view.today} loadFailed={view.planFailed} />
          {view.preConnectionCount > 0 ? (
            <div className="hidden lg:block">
              <PreConnectionBanner count={view.preConnectionCount} />
            </div>
          ) : null}
        </Area>
        {view.courses.length > 0 ? (
          <Area delay="[--enter-delay:90ms]" className="lg:col-start-1">
            <CoursesTable rows={view.courses} />
          </Area>
        ) : null}
      </div>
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
