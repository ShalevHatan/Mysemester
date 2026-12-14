'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/Button';
import { FilterChip } from '@/components/ui/FilterChip';
import { Tag, type TagTone } from '@/components/ui/Tag';
import { CUBE_CARD_MAX_LG, CUBE_CELL, cubeColor } from '@/components/ui/row-cube';
import type { CourseState } from '@/domain/course-state';
import type { CourseSummary } from '@/domain/course-summary';
import { formatDue } from '@/domain/format-due';
import {
  NO_FILTER,
  STATE_FILTERS,
  filterCounts,
  isFiltered,
  matches,
  parseFilter,
  writeFilter,
  type CoursesFilter,
} from './courses-filter';

const STATE_TONE: Record<CourseState, TagTone> = {
  'דורש תשומת לב': 'danger',
  בקצב: 'neutral',
};
const HEADING_ID = 'courses-heading';

/** "כל הקורסים": course-state chips, an exam-this-month toggle, and one row per course. */
export function CoursesTable({ rows }: { rows: CourseSummary[] }) {
  // The URL is the source of truth: a client navigation to `/?filter=…#courses` re-filters the table.
  const params = useSearchParams();
  const query = params.toString();
  const filter = parseFilter(params);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Arriving at #courses with a filter (a link to the filter) lands focus on the table's heading.
  useEffect(() => {
    if (window.location.hash !== '#courses' || !isFiltered(parseFilter(new URLSearchParams(query)))) return;
    headingRef.current?.focus();
  }, [query]);

  const choose = (next: CoursesFilter) => {
    const search = writeFilter(new URLSearchParams(window.location.search), next).toString();
    // Native replaceState is synced into useSearchParams without refetching the page.
    // The hash is dropped so a chip press never re-triggers the arrival focus above.
    window.history.replaceState(null, '', `${window.location.pathname}${search ? `?${search}` : ''}`);
  };

  const counts = filterCounts(rows, filter);
  const shown = rows.filter((r) => matches(r, filter));

  return (
    <section id="courses" aria-labelledby={HEADING_ID} className="material flex min-w-0 flex-col gap-4 p-5 scroll-mt-4 max-lg:p-4">
      <h2 id={HEADING_ID} ref={headingRef} tabIndex={-1} className="scroll-mt-4 self-start text-lg font-semibold">
        כל הקורסים <span className="text-text-muted tabular-nums">{rows.length}</span>
      </h2>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div role="group" aria-label="סינון לפי מצב" className="flex flex-wrap gap-2">
          {STATE_FILTERS.map((f) => (
            <FilterChip
              key={f.key}
              label={f.label}
              count={counts.state[f.key]}
              on={filter.state === f.key}
              onPress={() => choose({ ...filter, state: f.key })}
            />
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-6 w-px bg-separator max-sm:hidden" />
          <FilterChip
            label="מבחן בחודש הקרוב"
            count={counts.examMonth}
            on={filter.examMonth}
            onPress={() => choose({ ...filter, examMonth: !filter.examMonth })}
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-text-muted">אין קורסים שמתאימים לסינון.</p>
          {isFiltered(filter) ? (
            <Button variant="ghost" className="text-sm" onClick={() => choose(NO_FILTER)}>
              הצג הכול
            </Button>
          ) : null}
        </div>
      ) : (
        <table className="w-full border-separate border-spacing-x-0 border-spacing-y-2.5 text-start max-lg:block">
          <thead className="max-lg:sr-only">
            <tr className="text-sm text-text-muted">
              <th scope="col" className="px-4 pb-0 pt-1 text-start font-medium">קורס</th>
              <th scope="col" className="px-4 pb-0 pt-1 text-start font-medium">מצב</th>
              <th scope="col" className="px-4 pb-0 pt-1 text-start font-medium">ההגשה הבאה</th>
            </tr>
          </thead>
          <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-4">
            {shown.map((row) => (
              <tr
                key={row.id}
                style={cubeColor(row.color)}
                className={`max-lg:flex max-lg:flex-col max-lg:items-start max-lg:gap-2 max-lg:p-4 ${CUBE_CARD_MAX_LG}`}
              >
                <td className={`px-4 py-3 max-lg:block max-lg:p-0 ${CUBE_CELL.lg}`}>
                  <Link
                    href={`/courses/${row.id}`}
                    className="block text-card underline decoration-separator decoration-2 underline-offset-4 hover:decoration-current"
                  >
                    <bdi>{row.name}</bdi>
                  </Link>
                  {row.code ? <span className="text-sm text-text-muted tabular-nums">{row.code}</span> : null}
                </td>
                <td className={`px-4 py-3 max-lg:block max-lg:p-0 ${CUBE_CELL.lg}`}>
                  <Tag tone={STATE_TONE[row.state]}>{row.state}</Tag>
                </td>
                <td className={`px-4 py-3 max-lg:block max-lg:p-0 ${CUBE_CELL.lg}`}>
                  {row.next ? (
                    <div>
                      <bdi className="block font-medium">{row.next.title}</bdi>
                      <span className={`text-sm tabular-nums ${row.next.overdue ? 'font-semibold text-danger' : 'text-text-muted'}`}>
                        {row.next.overdue ? 'באיחור · ' : ''}
                        {formatDue(row.next.dueAt, row.next.dueHasTime)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-text-muted">אין הגשות פתוחות</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
