import { Suspense } from 'react';
import { CoursesIndex } from '@/components/courses/CoursesIndex';
import { courseSummaries } from '@/domain/course-summary';
import { requireUser } from '@/server/auth/require-user';
import { loadCourseSummaryInput } from '@/server/courses/load-courses';
import { createSupabaseServerClient } from '@/server/supabase/server';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'קורסים' };

/** The courses table, or an error line when it did not load. */
async function Courses() {
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const { input, failed, now } = await loadCourseSummaryInput(supabase);
  if (failed) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו לטעון את הקורסים. נסה לרענן את הדף.
      </p>
    );
  }
  if (input.courses.length === 0) {
    return <p className="text-text-muted">עדיין אין קורסים. הם יופיעו אחרי שתחבר את המודל או את הידיעון בהגדרות.</p>;
  }
  return <CoursesIndex rows={courseSummaries(input, now)} />;
}

export default function CoursesPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-page">קורסים</h1>
      <Suspense
        fallback={
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        }
      >
        <Courses />
      </Suspense>
    </div>
  );
}
