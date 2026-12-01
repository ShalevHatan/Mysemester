import { connection } from 'next/server';
import { Suspense } from 'react';
import { CalendarView, type StudyTarget } from '@/components/calendar/CalendarView';
import { weekDays } from '@/domain/calendar';
import { calendarWeek } from '@/domain/calendar-view';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { requireUser } from '@/server/auth/require-user';
import { loadCalendarInput } from '@/server/calendar/load-week';
import { createSupabaseServerClient } from '@/server/supabase/server';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'יומן' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function Calendar({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  await connection();
  await requireUser();
  const today = jerusalemDay(new Date());
  const asked = (await searchParams).week;
  const anchor = typeof asked === 'string' && DATE.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today;
  const days = weekDays(anchor);

  const supabase = await createSupabaseServerClient();
  const { input, failed } = await loadCalendarInput(supabase, days[0], days[6]);
  const week = calendarWeek(input, days, today);

  const courseName = new Map(input.courses.map((c) => [c.id, c.name]));
  const targets: StudyTarget[] = [
    ...input.assignments
      .filter((a) => (a.status === 'not_started' || a.status === 'in_progress') && a.kind !== 'quiz_open' && jerusalemDay(a.due_at) >= today)
      .sort((a, b) => a.due_at.localeCompare(b.due_at))
      .map((a) => ({ kind: 'assignment' as const, id: a.id, label: `${a.title} · ${courseName.get(a.course_id) ?? ''}` })),
    ...input.sheets
      .filter((s) => s.done_at === null)
      .map((s) => ({ kind: 'sheet' as const, id: s.id, label: `${s.label} · ${courseName.get(s.course_id) ?? ''}` })),
    ...input.courses.map((c) => ({ kind: 'course' as const, id: c.id, label: c.name })),
  ];

  return <CalendarView week={week} today={today} targets={targets} loadFailed={failed} />;
}

export default function CalendarPage(props: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-6">
          <h1 className="text-page">יומן</h1>
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        </div>
      }
    >
      <Calendar searchParams={props.searchParams} />
    </Suspense>
  );
}
