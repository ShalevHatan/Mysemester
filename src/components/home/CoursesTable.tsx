'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type FormEvent, type MouseEvent } from 'react';
import { addSheet, deleteSheet, toggleSheet } from '@/app/(app)/practice-actions';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Popover } from '@/components/ui/Popover';
import { Tag, type TagTone } from '@/components/ui/Tag';
import { toast } from '@/components/ui/Toaster';
import type { CourseState } from '@/domain/course-state';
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
  sheets: { id: string; label: string; topic?: string | null; done: boolean }[];
  examThisMonth: boolean;
};

type Sheet = CourseRow['sheets'][number];

const STATE_TONE: Record<CourseState, TagTone> = {
  'דורש תשומת לב': 'danger',
  'מאחור בתרגולים': 'warning',
  בקצב: 'neutral',
};
const SAVE_FAILED = 'לא הצלחנו לשמור. נסה שוב.';
const DELETE_FAILED = 'לא הצלחנו למחוק את הדף. הוא חזר לרשימה.';
const HEADING_ID = 'courses-heading';

function chipClasses(on: boolean, empty: boolean) {
  const base = 'pressable inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm';
  if (on) return `${base} border-accent bg-accent-bg font-semibold text-accent`;
  // Nothing to show: still read out with its count, but quiet and inert.
  if (empty) return `${base} cursor-not-allowed border-separator bg-transparent text-text-muted`;
  return `${base} border-checkbox-border bg-white`;
}

function FilterChip({
  label,
  count,
  on,
  onPress,
}: {
  label: string;
  count: number;
  on: boolean;
  onPress: () => void;
}) {
  // The chip that is on stays pressable even at 0, so it can always be turned off.
  const inert = count === 0 && !on;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-disabled={inert || undefined}
      onClick={inert ? undefined : onPress}
      className={chipClasses(on, inert)}
    >
      {label} <span className="tabular-nums">{count}</span>
    </button>
  );
}

function PracticePopover({ row, onDelete }: { row: CourseRow; onDelete: (sheet: Sheet) => void }) {
  const [label, setLabel] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const done = row.sheets.filter((s) => s.done).length;
  const total = row.sheets.length;

  const run = (action: () => Promise<{ error: boolean }>) =>
    startTransition(async () => {
      const { error } = await action();
      if (error) toast.error(SAVE_FAILED, { id: 'sheet-save-failed' });
    });

  const onAdd = (event: FormEvent) => {
    event.preventDefault();
    const clean = label.trim();
    if (!clean) return;
    run(async () => {
      const result = await addSheet(row.id, clean, requestId);
      if (!result.error) {
        setLabel('');
        setRequestId(crypto.randomUUID());
      }
      return result;
    });
  };

  const remove = (sheet: Sheet, event: MouseEvent<HTMLButtonElement>) => {
    // Focus moves to a neighbouring sheet (or the name field) before this row leaves.
    const item = event.currentTarget.closest('li');
    const neighbour = (item?.nextElementSibling ?? item?.previousElementSibling)?.querySelector<HTMLElement>(
      '[role="checkbox"]',
    );
    (neighbour ?? inputRef.current)?.focus();
    onDelete(sheet);
  };

  return (
    <Popover
      label={`דפי תרגול · ${row.name}`}
      triggerVariant="ghost"
      {...(total === 0
        ? {
            // No sheets yet: an invitation to add one, not an empty 0/0 bar.
            triggerLabel: `הוסף דף תרגול ב${row.name}`,
            triggerClassName: 'text-sm',
            trigger: 'הוסף דף תרגול',
          }
        : {
            triggerLabel: `${done}/${total}, סגרת ${done} מתוך ${total} דפים ב${row.name}`,
            triggerClassName: 'gap-3',
            trigger: (
              <>
                <span aria-hidden="true" className="h-1.5 w-20 shrink-0 overflow-hidden rounded-full bg-fill-strong">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${(done / total) * 100}%`, backgroundColor: row.color }}
                  />
                </span>
                <span className="tabular-nums">
                  {done}/{total}
                </span>
              </>
            ),
          })}
    >
      <div className="flex w-72 flex-col gap-3" aria-busy={pending}>
        <h3 className="text-base font-semibold">
          דפי תרגול · <bdi>{row.name}</bdi>
        </h3>
        {row.sheets.length > 0 ? (
          <ul className="flex flex-col">
            {row.sheets.map((sheet) => (
              <li key={sheet.id} className="flex items-center gap-1">
                <Checkbox
                  checked={sheet.done}
                  label={`סגור: ${sheet.label}`}
                  hideLabel
                  onCheckedChange={(checked) => run(() => toggleSheet(sheet.id, checked))}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <bdi className={sheet.done ? 'text-text-muted line-through' : ''}>{sheet.label}</bdi>
                  {sheet.topic ? <bdi className="text-sm text-text-muted">{sheet.topic}</bdi> : null}
                </span>
                <Button variant="ghost" aria-label={`מחק ${sheet.label}`} onClick={(e) => remove(sheet, e)}>
                  מחק
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-muted">עדיין אין דפי תרגול לקורס הזה.</p>
        )}
        <form onSubmit={onAdd} className="flex items-end gap-2">
          <label className="flex flex-1 flex-col gap-1 text-sm">
            שם הדף
            <input
              ref={inputRef}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="דף 5"
              maxLength={120}
              className="min-h-11 rounded-md border border-checkbox-border bg-white px-3"
            />
          </label>
          <Button type="submit" variant="primary" disabled={pending || !label.trim()}>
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
 * the very same sheet: its id, its order and whether it was closed.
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
        <table className="w-full border-collapse text-start max-lg:block">
          <thead className="max-lg:sr-only">
            <tr className="border-b border-checkbox-border/30 text-sm text-text-muted">
              <th scope="col" className="py-2 text-start font-medium">קורס</th>
              <th scope="col" className="py-2 text-start font-medium">מצב</th>
              <th scope="col" className="py-2 text-start font-medium">ההגשה הבאה</th>
              <th scope="col" className="py-2 text-start font-medium">תרגולים</th>
            </tr>
          </thead>
          <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
            {shown.map((row) => (
              <tr
                key={row.id}
                className="border-b border-checkbox-border/20 lg:last:border-0 max-lg:flex max-lg:flex-col max-lg:items-start max-lg:gap-2 max-lg:rounded-xl max-lg:border max-lg:bg-white max-lg:p-3"
              >
                <td className="py-3 pe-3 max-lg:block max-lg:p-0">
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
                    <div>
                      <Link
                        href={`/courses/${row.id}`}
                        className="block font-semibold underline decoration-separator decoration-2 underline-offset-4 hover:decoration-current"
                      >
                        <bdi>{row.name}</bdi>
                      </Link>
                      {row.code ? <span className="text-sm text-text-muted tabular-nums">{row.code}</span> : null}
                    </div>
                  </div>
                </td>
                <td className="py-3 pe-3 max-lg:block max-lg:p-0">
                  <Tag tone={STATE_TONE[row.state]}>{row.state}</Tag>
                </td>
                <td className="py-3 pe-3 max-lg:block max-lg:p-0">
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
                <td className="py-3 max-lg:block max-lg:p-0">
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
