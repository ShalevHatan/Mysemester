import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AssignmentsBoard } from '@/components/assignments/AssignmentsBoard';
import { requireUser } from '@/server/auth/require-user';
import { loadSourceHealth } from '@/server/sources/health';
import { createSupabaseServerClient } from '@/server/supabase/server';

export const metadata: Metadata = { title: 'מטלות' };

/** Two weeks of done items: enough to undo, not the whole semester. */
const DONE_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

/** The board's data, read once per request. */
async function loadBoard() {
  await requireUser();
  const now = Date.now();
  const supabase = await createSupabaseServerClient();
  const since = new Date(now - DONE_WINDOW_MS).toISOString();
  const [moodle, courses, items] = await Promise.all([
    loadSourceHealth(supabase, 'moodle', now),
    supabase.from('courses').select('id, name, color, moodle_url').is('archived_at', null).order('name'),
    supabase
      .from('assignments')
      .select(
        'id, course_id, title, kind, due_at, due_has_time, status, pre_connection, missing_since, source, is_manual_date, removed_at, moodle_url, first_seen_at, seen_at, previous_due_at, due_changed_at',
      )
      .is('removed_at', null)
      .neq('kind', 'quiz_open')
      .eq('pre_connection', false)
      .or(`status.in.(not_started,in_progress),done_at.gte."${since}"`)
      .order('due_at', { ascending: true }),
  ]);
  return { now, moodle, courses, items };
}

/** The assignments board, or an error line when its data did not load. */
async function Board() {
  const { now, moodle, courses, items } = await loadBoard();
  if (courses.error || items.error) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו לטעון את המטלות. נסה לרענן את הדף.
      </p>
    );
  }
  return <AssignmentsBoard items={items.data ?? []} courses={courses.data ?? []} connectedAt={moodle.source?.connectedAt ?? null} now={now} />;
}

export default function AssignmentsPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-page">מטלות</h1>
      <Suspense
        fallback={
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        }
      >
        <Board />
      </Suspense>
    </div>
  );
}
