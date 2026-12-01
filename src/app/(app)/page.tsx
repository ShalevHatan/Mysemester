import { connection } from 'next/server';
import { Suspense } from 'react';
import { HomeList } from '@/components/home/HomeList';
import { examWindow, UpcomingExams } from '@/components/home/UpcomingExams';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';

async function Items() {
  await connection();
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const range = examWindow();
  const firstSource = (kind: 'moodle' | 'yedion') =>
    supabase
      .from('calendar_sources')
      .select('last_success_at, last_error_code')
      .eq('kind', kind)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
  const [source, yedion, courses, items, exams] = await Promise.all([
    firstSource('moodle'),
    firstSource('yedion'),
    supabase.from('courses').select('id, name, color').order('name'),
    supabase
      .from('assignments')
      .select('id, course_id, title, due_at, missing_since')
      .is('removed_at', null)
      .neq('kind', 'quiz_open')
      .in('status', ['not_started', 'in_progress'])
      .order('due_at', { ascending: true }),
    // A day of slack on each side; UpcomingExams applies the exact window (today in Jerusalem).
    supabase
      .from('exams')
      .select('id, course_id, kind, moed, starts_at, location, registered, missing_since')
      .gte('starts_at', range.from)
      .lte('starts_at', range.to)
      .order('starts_at', { ascending: true }),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <UpcomingExams
        exams={exams.data ?? []}
        courses={courses.data ?? []}
        loadFailed={Boolean(exams.error || yedion.error)}
        source={
          yedion.data
            ? { lastSuccessAt: yedion.data.last_success_at, lastErrorCode: yedion.data.last_error_code }
            : null
        }
      />
      <HomeList
      loadFailed={Boolean(source.error || courses.error || items.error)}
      source={
        source.data
          ? { lastSuccessAt: source.data.last_success_at, lastErrorCode: source.data.last_error_code }
          : null
      }
      courses={courses.data ?? []}
      items={items.data ?? []}
      />
    </div>
  );
}

export default function HomePage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">השבוע שלי</h1>
      <div className="mt-6">
        <Suspense fallback={<p role="status" className="text-text-muted">טוען…</p>}>
          <Items />
        </Suspense>
      </div>
    </>
  );
}
