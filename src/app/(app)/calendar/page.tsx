import { Suspense } from 'react';
import { CalendarView } from '@/components/calendar/CalendarView';
import { MonthView } from '@/components/calendar/MonthView';
import { monthDays, weekDays } from '@/domain/calendar';
import { calendarWeek, hiddenSessions, studyTargets } from '@/domain/calendar-view';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { requireUser } from '@/server/auth/require-user';
import { loadCalendarInput } from '@/server/calendar/load-week';
import { createSupabaseServerClient } from '@/server/supabase/server';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'יומן' };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The calendar itself: the month view for `?view=month`, the week otherwise. */
async function Calendar({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  await requireUser();
  const today = jerusalemDay(new Date());
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();

  if (params.view === 'month') {
    const month = typeof params.month === 'string' && MONTH.test(params.month) ? params.month : today.slice(0, 7);
    const days = monthDays(month);
    const { input, failed } = await loadCalendarInput(supabase, days[0], days[days.length - 1]);
    return <MonthView month={month} data={calendarWeek(input, days, today)} today={today} legend={input.courses} hidden={hiddenSessions(input)} loadFailed={failed} />;
  }

  const asked = params.week;
  const anchor = typeof asked === 'string' && DATE.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today;
  const days = weekDays(anchor);

  const { input, failed } = await loadCalendarInput(supabase, days[0], days[6]);
  const week = calendarWeek(input, days, today);

  const targets = studyTargets(input, today);

  return <CalendarView week={week} today={today} targets={targets} legend={input.courses} hidden={hiddenSessions(input)} loadFailed={failed} />;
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
