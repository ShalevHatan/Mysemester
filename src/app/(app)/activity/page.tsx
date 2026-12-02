import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ActivityList } from '@/components/courses/NotesActivity';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';

export const metadata: Metadata = { title: 'פעילות אחרונה' };

async function Activity() {
  await connection();
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const [rows, courses] = await Promise.all([
    supabase.from('activity_log').select('id, course_id, kind, actor, title, details, created_at').order('created_at', { ascending: false }).limit(150),
    supabase.from('courses').select('id, name'),
  ]);
  if (rows.error || courses.error) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו לטעון את הפעילות. נסה לרענן את הדף.
      </p>
    );
  }
  return (
    <section aria-label="פעילות בכל הקורסים" className="material p-5 md:p-6">
      <ActivityList rows={rows.data ?? []} courseNames={new Map((courses.data ?? []).map((c) => [c.id, c.name]))} />
    </section>
  );
}

export default function ActivityPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-page">פעילות אחרונה</h1>
      <p className="-mt-4 text-text-muted">מה השתנה בקורסים שלך: מהסנכרון ומהפעולות שלך, החדש למעלה.</p>
      <Suspense
        fallback={
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        }
      >
        <Activity />
      </Suspense>
    </div>
  );
}
