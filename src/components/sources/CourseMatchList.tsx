'use client';

import { useState, useTransition } from 'react';
import { keepCourseSeparate, mergeCourse } from '@/app/(app)/settings/sources/actions';
import { MATCH_HEADING_ID } from './heading-ids';
import { useAnnounce } from './SourcesAnnouncer';

export type PendingCourse = { courseId: string; name: string };
export type MatchOption = { id: string; name: string };

const button = 'pressable min-h-11 rounded-md border border-neutral-900 px-6 font-medium disabled:opacity-60';

/**
 * Courses from the Yedion whose name matched no Moodle course. The student either joins
 * one to a Moodle course (only coded courses are offered: the database refuses to merge
 * two coded courses) or keeps it separate. Either way the row leaves the list.
 */
export function CourseMatchList({ pending, options }: { pending: PendingCourse[]; options: MatchOption[] }) {
  return (
    <section aria-labelledby={MATCH_HEADING_ID} className="flex flex-col gap-3">
      <h2 id={MATCH_HEADING_ID} tabIndex={-1} className="text-lg font-semibold">
        קורסים לאישור התאמה
      </h2>
      <p className="text-sm text-text-muted">
        לקורסים האלה מהידיעון לא נמצא קורס במודל באותו שם. אם זה אותו קורס, בחר אותו וחבר.
      </p>
      <ul className="flex flex-col divide-y divide-neutral-200">
        {pending.map((course) => (
          <li key={course.courseId} className="py-3">
            <MatchRow course={course} options={options} />
          </li>
        ))}
      </ul>
    </section>
  );
}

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
          <select
            id={selectId}
            value={into}
            onChange={(e) => setInto(e.target.value)}
            disabled={busy}
            className="min-h-11 rounded-md border border-neutral-500 bg-background px-3 font-normal"
          >
            <option value="">בחר קורס</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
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
