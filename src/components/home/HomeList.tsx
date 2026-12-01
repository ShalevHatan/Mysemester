import Link from 'next/link';
import { formatDue } from '@/domain/format-due';
import { isStale } from '@/lib/sync/freshness';

export type HomeItem = {
  id: string;
  course_id: string;
  title: string;
  due_at: string;
  missing_since: string | null;
};
export type HomeCourse = { id: string; name: string; color: string };
export type HomeListProps = {
  courses: HomeCourse[];
  items: HomeItem[];
  /** The Moodle source, or null when none is connected. */
  source: { lastSuccessAt: string | null; lastErrorCode: string | null } | null;
  /** A query failed: say so instead of showing an empty list. */
  loadFailed: boolean;
  /** For tests; defaults to the current time inside isStale. */
  now?: number;
};

const connectLink = (
  <Link href="/settings/sources" className="font-medium underline">
    חבר את המודל
  </Link>
);

// Temporary list until the stage 4 home screen: open items grouped by course.
export function HomeList({ courses, items, source, loadFailed, now }: HomeListProps) {
  if (loadFailed) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו לטעון את המטלות. נסה לרענן את הדף.
      </p>
    );
  }

  if (!source && items.length === 0) {
    return (
      <p className="max-w-prose rounded-md border border-dashed border-neutral-400 p-6">
        עוד לא חיברת את המודל. {connectLink}
      </p>
    );
  }

  const byCourse = Map.groupBy(items, (i) => i.course_id);
  const groups = courses.filter((c) => byCourse.has(c.id));

  return (
    <div className="flex max-w-prose flex-col gap-6">
      {source ? (
        <p className="text-sm text-text-muted">
          {source.lastSuccessAt ? `עודכן לאחרונה: ${formatDue(source.lastSuccessAt)}` : 'עדיין לא סונכרן'}
          {isStale(source.lastSuccessAt, source.lastErrorCode, now, 'moodle') ? (
            <span className="font-medium text-foreground"> · המידע עשוי להיות מיושן</span>
          ) : null}
        </p>
      ) : (
        <p>המודל לא מחובר. {connectLink}</p>
      )}
      {groups.length === 0 ? <p className="text-text-muted">אין מטלות פתוחות.</p> : null}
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
                <span>
                  <bdi>{item.title}</bdi>
                  {item.missing_since ? (
                    <>
                      {' '}
                      <span className="ms-1 text-sm font-medium">לא הופיע בייצוא האחרון</span>
                    </>
                  ) : null}
                </span>
                <span className="text-text-muted">{formatDue(item.due_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
