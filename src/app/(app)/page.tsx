import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { formatDue } from '@/domain/format-due';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';

// Temporary list until the stage 4 home screen: open items grouped by course.
async function Items() {
  await connection();
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const [sources, courses, items] = await Promise.all([
    supabase.from('calendar_sources').select('id', { count: 'exact', head: true }),
    supabase.from('courses').select('id, name, color').order('name'),
    supabase
      .from('assignments')
      .select('id, course_id, title, due_at')
      .is('removed_at', null)
      .neq('kind', 'quiz_open')
      .in('status', ['not_started', 'in_progress'])
      .order('due_at', { ascending: true }),
  ]);

  if (!sources.count) {
    return (
      <p className="max-w-prose rounded-md border border-dashed border-neutral-400 p-6">
        עוד לא חיברת את המודל.{' '}
        <Link href="/settings/sources" className="font-medium underline">
          חבר את המודל
        </Link>
      </p>
    );
  }

  const byCourse = Map.groupBy(items.data ?? [], (i) => i.course_id);
  const groups = (courses.data ?? []).filter((c) => byCourse.has(c.id));
  if (groups.length === 0) return <p className="text-text-muted">אין מטלות פתוחות.</p>;

  return (
    <div className="flex max-w-prose flex-col gap-6">
      {groups.map((course) => (
        <section key={course.id} aria-labelledby={`course-${course.id}`}>
          <h2 id={`course-${course.id}`} className="flex items-center gap-2 text-lg font-semibold">
            <span
              aria-hidden="true"
              className="inline-block size-3 shrink-0 rounded-full"
              style={{ backgroundColor: course.color }}
            />
            <bdi>{course.name}</bdi>
          </h2>
          <ul className="mt-2 divide-y divide-neutral-200">
            {byCourse.get(course.id)!.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-x-4 py-2">
                <bdi>{item.title}</bdi>
                <span className="text-text-muted">{formatDue(item.due_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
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
