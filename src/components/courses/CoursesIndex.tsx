'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useId, useState } from 'react';
import { CUBE_CARD, CUBE_CELL, cubeColor } from '@/components/ui/row-cube';
import { Tag, type TagTone } from '@/components/ui/Tag';
import type { CourseState } from '@/domain/course-state';
import { daysUntilText, searchSummaries, sortSummaries, type CourseSummary, type SortDir, type SortKey } from '@/domain/course-summary';
import { formatDue } from '@/domain/format-due';
import { filterCounts, matches, parseFilter, STATE_FILTERS, writeFilter, type CoursesFilter } from '@/components/home/courses-filter';

const STATE_TONE: Record<CourseState, TagTone> = { 'דורש תשומת לב': 'danger', 'מאחור בתרגולים': 'warning', בקצב: 'neutral' };

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'קורס' },
  { key: 'state', label: 'מצב' },
  { key: 'next', label: 'ההגשה הבאה' },
  { key: 'open', label: 'מטלות פתוחות' },
  { key: 'sheets', label: 'תרגולים' },
  { key: 'exam', label: 'מבחן' },
];

function Sheets({ done, total }: { done: number; total: number }) {
  if (total === 0) return <span className="text-text-muted">טרם הוזנו</span>;
  return (
    <span className="inline-flex items-center gap-2 tabular-nums">
      <span aria-hidden="true" className="h-1.5 w-16 overflow-hidden rounded-full bg-fill-strong">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </span>
      <span>
        {done}/{total}
      </span>
      <span className="sr-only">דפים סגורים</span>
    </span>
  );
}

function Exam({ row }: { row: CourseSummary }) {
  if (!row.exam) return <span className="text-text-muted">אין מועד ידוע</span>;
  return (
    <span className="flex flex-col">
      <span>{row.exam.label}</span>
      <span className="text-sm tabular-nums text-text-muted">
        {formatDue(row.exam.startsAt)} · {daysUntilText(row.exam.days)}
      </span>
    </span>
  );
}

function Next({ row }: { row: CourseSummary }) {
  if (!row.next) return <span className="text-text-muted">אין הגשות פתוחות</span>;
  return (
    <span className="flex flex-col">
      <bdi>{row.next.title}</bdi>
      <span className={`text-sm tabular-nums ${row.next.overdue ? 'font-medium text-danger' : 'text-text-muted'}`}>
        {row.next.overdue ? 'באיחור · ' : ''}
        {formatDue(row.next.dueAt)}
      </span>
    </span>
  );
}

const CourseName = ({ row }: { row: CourseSummary }) => (
  <span className="flex flex-col">
    <Link href={`/courses/${row.id}`} className="text-card underline decoration-separator decoration-2 underline-offset-4 hover:decoration-current">
      <bdi>{row.name}</bdi>
    </Link>
    {row.code ? <span className="text-sm tabular-nums text-text-muted">{row.code}</span> : null}
  </span>
);

/**
 * "קורסים": every course with its state, next submission, open items, sheets and next exam.
 * Live search, sort by any column (aria-sort), and the saved views as filters with a count
 * each ("דורש תשומת לב", "מבחן בחודש הקרוב"), kept in the URL.
 */
export function CoursesIndex({ rows }: { rows: CourseSummary[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filter = parseFilter(params);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'state', dir: 'ascending' });
  const searchId = useId();
  const countId = useId();

  const setFilter = (next: CoursesFilter) => {
    const qs = writeFilter(new URLSearchParams(params.toString()), next).toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const searched = searchSummaries(rows, query);
  const counts = filterCounts(searched, filter);
  const shown = sortSummaries(searched.filter((r) => matches(r, filter)), sort.key, sort.dir);
  const toggleSort = (key: SortKey) =>
    setSort((s) => ({ key, dir: s.key === key && s.dir === 'ascending' ? 'descending' : 'ascending' }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={searchId} className="flex min-w-60 flex-1 flex-col gap-1 text-sm font-medium md:max-w-sm">
          חיפוש קורס
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="שם או מספר קורס"
            aria-describedby={countId}
            className="min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal"
          />
        </label>
        <p id={countId} role="status" className="pb-3 text-sm text-text-muted">
          {shown.length === rows.length ? `${rows.length} קורסים` : `${shown.length} מתוך ${rows.length} קורסים`}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="סינון לפי מצב">
        {STATE_FILTERS.map((f) => {
          const n = counts.state[f.key];
          const pressed = filter.state === f.key;
          const empty = n === 0 && !pressed;
          return (
            <button
              key={f.key}
              type="button"
              aria-pressed={pressed}
              aria-disabled={empty || undefined}
              onClick={() => !empty && setFilter({ ...filter, state: f.key })}
              className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-separator bg-white px-4 text-sm font-medium aria-disabled:opacity-60 aria-pressed:border-accent aria-pressed:bg-accent-bg aria-pressed:text-accent"
            >
              {f.label}
              <span className="tabular-nums text-text-muted">{n}</span>
            </button>
          );
        })}
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-separator" />
        <button
          type="button"
          aria-pressed={filter.examMonth}
          onClick={() => setFilter({ ...filter, examMonth: !filter.examMonth })}
          className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-separator bg-white px-4 text-sm font-medium aria-pressed:border-accent aria-pressed:bg-accent-bg aria-pressed:text-accent"
        >
          מבחן בחודש הקרוב
          <span className="tabular-nums text-text-muted">{counts.examMonth}</span>
        </button>
      </div>

      {shown.length === 0 ? (
        <div className="material flex flex-wrap items-center gap-3 p-5">
          <p className="text-text-muted">{query ? 'לא נמצאו קורסים לחיפוש הזה.' : 'אין קורסים במצב הזה.'}</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFilter({ state: 'all', examMonth: false });
            }}
            className="pressable min-h-11 font-medium text-accent underline underline-offset-4"
          >
            הצג הכול
          </button>
        </div>
      ) : (
        <>
          <div className="hidden md:block">
            <table className="w-full border-separate border-spacing-x-0 border-spacing-y-2.5 text-start">
              <caption className="sr-only">כל הקורסים</caption>
              <thead className="text-sm text-text-muted">
                <tr>
                  {COLUMNS.map((c) => (
                    <th
                      key={c.key}
                      scope="col"
                      aria-sort={sort.key === c.key ? sort.dir : undefined}
                      className="px-4 py-0 text-start font-medium"
                    >
                      <button type="button" onClick={() => toggleSort(c.key)} className="pressable -mx-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 hover:text-foreground">
                        {c.label}
                        <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-3.5 ${sort.key === c.key ? 'text-foreground' : 'opacity-40'}`} fill="none">
                          <path
                            d={sort.key === c.key && sort.dir === 'descending' ? 'M4 6l4 4 4-4' : 'M4 10l4-4 4 4'}
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} style={cubeColor(r.color)}>
                    <th scope="row" className={`px-4 py-3 text-start font-normal ${CUBE_CELL.md}`}>
                      <CourseName row={r} />
                    </th>
                    <td className={`px-4 py-3 ${CUBE_CELL.md}`}>
                      <Tag tone={STATE_TONE[r.state]}>{r.state}</Tag>
                    </td>
                    <td className={`px-4 py-3 ${CUBE_CELL.md}`}>
                      <Next row={r} />
                    </td>
                    <td className={`px-4 py-3 tabular-nums ${CUBE_CELL.md}`}>{r.openCount}</td>
                    <td className={`px-4 py-3 ${CUBE_CELL.md}`}>
                      <Sheets done={r.sheetsDone} total={r.sheetsTotal} />
                    </td>
                    <td className={`px-4 py-3 ${CUBE_CELL.md}`}>
                      <Exam row={r} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-4 md:hidden" aria-label="כל הקורסים">
            {shown.map((r) => (
              <li key={r.id} style={cubeColor(r.color)} className={`flex flex-col gap-3 p-4 ${CUBE_CARD}`}>
                <div className="flex items-start justify-between gap-3">
                  <CourseName row={r} />
                  <Tag tone={STATE_TONE[r.state]}>{r.state}</Tag>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  <div className="col-span-2 flex flex-col">
                    <dt className="text-text-muted">ההגשה הבאה</dt>
                    <dd>
                      <Next row={r} />
                    </dd>
                  </div>
                  <div className="flex flex-col">
                    <dt className="text-text-muted">מטלות פתוחות</dt>
                    <dd className="tabular-nums">{r.openCount}</dd>
                  </div>
                  <div className="flex flex-col">
                    <dt className="text-text-muted">תרגולים</dt>
                    <dd>
                      <Sheets done={r.sheetsDone} total={r.sheetsTotal} />
                    </dd>
                  </div>
                  <div className="col-span-2 flex flex-col">
                    <dt className="text-text-muted">מבחן</dt>
                    <dd>
                      <Exam row={r} />
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
