import Link from 'next/link';
import { MATCH_HEADING_ID } from '@/components/sources/heading-ids';

/** "קורס אחד" or "3 קורסים": how many Yedion courses wait for the student to pick their Moodle course. */
export const courseMatchText = (count: number) =>
  count === 1 ? 'קורס אחד מתחנת המידע מחכה שתבחר לאיזה קורס במודל הוא שייך.' : `${count} קורסים מתחנת המידע מחכים שתבחר לאיזה קורס במודל הם שייכים.`;

/**
 * Shown on the home while a Yedion course waits for the student to pick its Moodle course (the
 * system joins a course on its own only when exactly one fits both ways). The list itself is on
 * the sources page.
 */
export function CourseMatchBanner({ count }: { count: number }) {
  return (
    <div role="status" className="flex flex-col gap-1 rounded-xl border border-separator bg-fill p-4">
      <p className="font-semibold">יש קורסים לאישור התאמה</p>
      <p className="text-sm">
        {courseMatchText(count)} כך השיעורים, המבחנים והמטלות יופיעו יחד.{' '}
        <Link href={`/settings/sources#${MATCH_HEADING_ID}`} className="font-medium text-accent underline underline-offset-4">
          לאישור ההתאמה
        </Link>
      </p>
    </div>
  );
}
