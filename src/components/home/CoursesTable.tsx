'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type FormEvent, type MouseEvent } from 'react';
import { addSheet, deleteSheet } from '@/app/(app)/practice-actions';
import { Button } from '@/components/ui/Button';
import { FilterChip } from '@/components/ui/FilterChip';
import { Popover } from '@/components/ui/Popover';
import { Tag, type TagTone } from '@/components/ui/Tag';
import { CUBE_CARD_MAX_LG, CUBE_CELL, cubeColor } from '@/components/ui/row-cube';
import { toast } from '@/components/ui/Toaster';
import type { CourseState } from '@/domain/course-state';
import { MAX_TOPIC } from '@/domain/manual-item';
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

export type CourseRow = {
  id: string;
  name: string;
  code: string | null;
  color: string;
  state: CourseState;
  next: { title: string; due: string; overdue: boolean } | null;
  /** The practice done in the course, newest first. */
  sheets: { id: string; label: string; topic?: string | null; doneAt: string }[];
  examThisMonth: boolean;
};

type Sheet = CourseRow['sheets'][number];

const STATE_TONE: Record<CourseState, TagTone> = {
  'דורש תשומת לב': 'danger',
  בקצב: 'neutral',
};
const SAVE_FAILED = 'לא הצלחנו לשמור. נסה שוב.';
const DELETE_FAILED = 'לא הצלחנו למחוק את הדף. הוא חזר לרשימה.';
const HEADING_ID = 'courses-heading';

const FIELD = 'min-h-11 rounded-md border border-checkbox-border bg-white px-3';

/**
 * "דף תרגול אחרון שנעשה": the name and topic of the last practice done in the course. Pressing it opens
 * the course's practice log, with a short form that records one more.
 */
function PracticePopover({ row, onDelete }: { row: CourseRow; onDelete: (sheet: Sheet) => void }) {
  const [label, setLabel] = useState('');
  const [topic, setTopic] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const last = row.sheets[0];

  const onAdd = (event: FormEvent) => {
    event.preventDefault();
    const clean = label.trim();
    if (!clean) return;
    startTransition(async () => {
      const { error } = await addSheet(row.id, clean, requestId, topic);
      if (error) {
        toast.error(SAVE_FAILED, { id: 'sheet-save-failed' });
        return;
      }
      setLabel('');
      setTopic('');
      setRequestId(crypto.randomUUID());
    });
  };

  const remove = (sheet: Sheet, event: MouseEvent<HTMLButtonElement>) => {
    // Focus moves to a neighbouring sheet (or the name field) before this row leaves.
    const item = event.currentTarget.closest('li');
    const neighbour = (item?.nextElementSibling ?? item?.previousElementSibling)?.querySelector<HTMLElement>('button');
    (neighbour ?? inputRef.current)?.focus();
    onDelete(sheet);
  };

  return (
    <Popover
      label={`מעקב תרגולים שנעשו · ${row.name}`}
      triggerVariant="ghost"
      {...(last
        ? {
            // The name is the content itself, so it always holds the visible text.
            triggerClassName: 'text-start',
            trigger: (
              <span className="flex flex-col items-start">
                <span>
                  <span className="sr-only">דף תרגול אחרון שנעשה ב{row.name}: </span>
                  <bdi className="font-medium">{last.label}</bdi>
                </span>
                {last.topic ? <bdi className="text-sm text-text-muted">{last.topic}</bdi> : null}
              </span>
            ),
          }
        : {
            // Nothing recorded yet: an invitation to add the first one.
            triggerLabel: `הוסף דף תרגול ב${row.name}`,
            triggerClassName: 'text-sm',
            trigger: 'הוסף דף תרגול',
          })}
    >
      <div className="flex w-72 flex-col gap-3" aria-busy={pending}>
        <h3 className="text-base font-semibold">
          מעקב תרגולים שנעשו · <bdi>{row.name}</bdi>
        </h3>
        {row.sheets.length > 0 ? (
          <ul aria-label="תרגולים שנעשו" className="flex flex-col">
            {row.sheets.map((sheet) => (
              <li key={sheet.id} className="flex items-center gap-1">
                <span className="flex min-w-0 flex-1 flex-col">
                  <bdi>{sheet.label}</bdi>
                  {sheet.topic ? <bdi className="text-sm text-text-muted">{sheet.topic}</bdi> : null}
                </span>
                <Button variant="ghost" aria-label={`מחק ${sheet.label}`} onClick={(e) => remove(sheet, e)}>
                  מחק
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">עדיין לא נרשמו תרגולים בקורס הזה.</p>
        )}
        <form onSubmit={onAdd} className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-sm">
            שם התרגול
            <input ref={inputRef} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="תרגול 5" maxLength={120} autoComplete="off" className={FIELD} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            נושא
            <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="רקורסיה" maxLength={MAX_TOPIC} autoComplete="off" className={FIELD} />
          </label>
          <Button type="submit" variant="primary" disabled={pending || !label.trim()} className="self-start px-6">
            הוסף
          </Button>
        </form>
      </div>
    </Popover>
  );
}

/**
 * Deleting a sheet hides it at once and offers "בטל" for as long as the toast stays up.
 * The delete is sent only when the toast closes (or the table unmounts), so undo restores
 * the very same sheet: its id, its topic and its day.
 */
function useUndoableSheetDelete() {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const waiting = useRef(new Set<string>());
  const mounted = useRef(true);

  const setHiddenFor = (id: string, on: boolean) =>
    setHidden((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const commit = (id: string) => {
    if (!waiting.current.delete(id)) return;
    void deleteSheet(id).then(({ error }) => {
      if (!error || !mounted.current) return;
      setHiddenFor(id, false);
      toast.error(DELETE_FAILED, { id: 'sheet-delete-failed' });
    });
  };

  const undo = (id: string) => {
    if (!waiting.current.delete(id)) return;
    setHiddenFor(id, false);
  };

  const remove = (sheet: Sheet) => {
    waiting.current.add(sheet.id);
    setHiddenFor(sheet.id, true);
    toast('דף התרגול נמחק', {
      id: `sheet-deleted-${sheet.id}`,
      description: sheet.label,
      action: { label: 'בטל', onClick: () => undo(sheet.id) },
      onAutoClose: () => commit(sheet.id),
      onDismiss: () => commit(sheet.id),
    });
  };

  useEffect(() => {
    mounted.current = true;
    const pending = waiting.current;
    return () => {
      mounted.current = false;
      // Leaving the page keeps the delete: send what is still waiting, and close its toast.
      for (const id of [...pending]) {
        commit(id);
        toast.dismiss(`sheet-deleted-${id}`);
      }
    };
    // commit only touches refs and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { hidden, remove };
}

/** "כל הקורסים": course-state chips, an exam-this-month toggle, and one row per course. */
export function CoursesTable({ rows }: { rows: CourseRow[] }) {
  // The URL is the source of truth: a client navigation to `/?filter=…#courses` re-filters the table.
  const params = useSearchParams();
  const query = params.toString();
  const filter = parseFilter(params);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { hidden, remove } = useUndoableSheetDelete();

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
              <th scope="col" className="px-4 pb-0 pt-1 text-start font-medium">דף תרגול אחרון שנעשה</th>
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
                        {row.next.due}
                      </span>
                    </div>
                  ) : (
                    <span className="text-text-muted">אין הגשות פתוחות</span>
                  )}
                </td>
                <td className={`px-4 py-3 max-lg:block max-lg:p-0 ${CUBE_CELL.lg}`}>
                  <span aria-hidden="true" className="block text-sm text-text-muted lg:hidden">
                    דף תרגול אחרון שנעשה
                  </span>
                  <PracticePopover
                    row={hidden.size ? { ...row, sheets: row.sheets.filter((s) => !hidden.has(s.id)) } : row}
                    onDelete={remove}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
