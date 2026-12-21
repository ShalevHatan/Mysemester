'use client';

import { useState, useTransition } from 'react';
import { keepCourseSeparate, mergeCourse } from '@/app/(app)/settings/sources/actions';
import { MATCH_HEADING_ID } from './heading-ids';
import { useAnnounce } from './SourcesAnnouncer';
import { buttonClasses } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';

/** A Yedion course waiting to be matched, and a Moodle course it can join. */
export type PendingCourse = { courseId: string; name: string };
export type MatchOption = { id: string; name: string };

const button = buttonClasses('secondary');

/**
 * Courses from the Yedion whose name matched no Moodle course. The student either joins
 * one to a Moodle course (only coded courses are offered: the database refuses to merge
 * two coded courses) or keeps it separate. Either way the row leaves the list.
 * `pending` could be one of several Moodle courses and is asked about; `waiting` looks like
 * none yet and joins on its own when Moodle sends it, so it stays folded away.
 */
export function CourseMatchList({ pending, waiting, options }: { pending: PendingCourse[]; waiting: PendingCourse[]; options: MatchOption[] }) {
  const rows = (courses: PendingCourse[]) => (
    <ul className="flex flex-col divide-y divide-neutral-200">
      {courses.map((course) => (
        <li key={course.courseId} className="py-3">
          <MatchRow course={course} options={options} />
        </li>
      ))}
    </ul>
  );
  return (
    <section aria-labelledby={MATCH_HEADING_ID} className="flex flex-col gap-3">
      {/* One heading for the section, so focus that lands on it survives the last match. */}
      <h2 id={MATCH_HEADING_ID} tabIndex={-1} className="text-lg font-semibold">
        {pending.length > 0 ? 'קורסים לאישור התאמה' : 'קורסים מהידיעון'}
      </h2>
      {pending.length > 0 ? (
        <>
          <p className="text-sm text-text-muted">
            לקורסים האלה מהידיעון לא נמצא קורס במודל באותו שם. אם זה אותו קורס, בחר אותו וחבר.
          </p>
          {rows(pending)}
        </>
      ) : null}
      {waiting.length > 0 ? (
        <details className="flex flex-col gap-2">
          <summary className="min-h-11 cursor-pointer py-2 font-medium">
            קורסים מהידיעון שעוד לא הופיעו במודל ({waiting.length})
          </summary>
          <p className="text-sm text-text-muted">
            הם יתחברו לבד לקורס במודל כשתופיע בו מטלה או בוחן. אם קורס כזה כבר נמצא במודל בשם אחר, אפשר לחבר אותו כאן.
          </p>
          {rows(waiting)}
        </details>
      ) : null}
    </section>
  );
}

/** One unmatched course: join it to a Moodle course, or keep it separate. */
function MatchRow({ course, options }: { course: PendingCourse; options: MatchOption[] }) {
  const [into, setInto] = useState('');
  const [busy, start] = useTransition();
  const announce = useAnnounce();
  const selectId = `match-${course.courseId}`;

  const onMerge = () => {
    if (!into) {
      announce({ text: 'בחר קורס מהרשימה.', isError: true, focusId: selectId });
      return;
    }
    start(async () => {
      const { error } = await mergeCourse(course.courseId, into);
      announce(
        error
          ? { text: 'לא הצלחנו לחבר את הקורסים. נסה שוב.', isError: true, focusId: MATCH_HEADING_ID }
          : { text: 'הקורסים חוברו', isError: false, focusId: MATCH_HEADING_ID },
      );
    });
  };

  const onSeparate = () => {
    start(async () => {
      const { error } = await keepCourseSeparate(course.courseId);
      announce(
        error
          ? { text: 'לא הצלחנו לשמור את הקורס כנפרד. נסה שוב.', isError: true, focusId: MATCH_HEADING_ID }
          : { text: 'הקורס נשמר כנפרד', isError: false, focusId: MATCH_HEADING_ID },
      );
    });
  };

  return (
    <div role="group" aria-label={course.name} className="flex flex-col gap-2">
      <p className="font-medium">
        <bdi>{course.name}</bdi>
      </p>
      {options.length > 0 ? (
        <label htmlFor={selectId} className="flex flex-col gap-1 text-sm font-medium">
          זה אותו קורס כמו…
          <Select id={selectId} value={into} onChange={(e) => setInto(e.target.value)} disabled={busy}>
            <option value="">בחר קורס</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </label>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {options.length > 0 ? (
          <button type="button" onClick={onMerge} disabled={busy} aria-busy={busy} className={button}>
            חבר
          </button>
        ) : null}
        <button type="button" onClick={onSeparate} disabled={busy} aria-busy={busy} className={button}>
          קורס נפרד
        </button>
      </div>
      {busy ? (
        <p role="status" className="text-sm text-text-muted">
          שומר…
        </p>
      ) : null}
    </div>
  );
}
