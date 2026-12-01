import { connection } from 'next/server';
import { Suspense } from 'react';
import { HomeList } from '@/components/home/HomeList';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';

async function Items() {
  await connection();
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const [source, courses, items] = await Promise.all([
    supabase
      .from('calendar_sources')
      .select('last_success_at, last_error_code')
      .eq('kind', 'moodle')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase.from('courses').select('id, name, color').order('name'),
    supabase
      .from('assignments')
      .select('id, course_id, title, due_at, missing_since')
      .is('removed_at', null)
      .neq('kind', 'quiz_open')
      .in('status', ['not_started', 'in_progress'])
      .order('due_at', { ascending: true }),
  ]);

  return (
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
