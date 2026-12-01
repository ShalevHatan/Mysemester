'use client';

import { useSearchParams } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { addSheet, deleteSheet, toggleSheet } from '@/app/(app)/practice-actions';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Popover } from '@/components/ui/Popover';
import { Tag, type TagTone } from '@/components/ui/Tag';
import { toast } from '@/components/ui/Toaster';
import type { CourseState } from '@/domain/course-state';

export type CourseRow = {
  id: string;
  name: string;
  code: string | null;
  color: string;
  state: CourseState;
  next: { title: string; due: string; overdue: boolean } | null;
  sheets: { id: string; label: string; done: boolean }[];
  examThisMonth: boolean;
};

const FILTERS = [
  { key: 'all', label: 'הכול' },
  { key: 'attention', label: 'דורש תשומת לב' },
  { key: 'behind', label: 'מאחור בתרגולים' },
  { key: 'ontrack', label: 'בקצב' },
  { key: 'exam-month', label: 'מבחן בחודש הקרוב' },
] as const;
type FilterKey = (typeof FILTERS)[number]['key'];

const STATE_BY_FILTER: Partial<Record<FilterKey, CourseState>> = {
  attention: 'דורש תשומת לב',
  behind: 'מאחור בתרגולים',
  ontrack: 'בקצב',
};
const STATE_TONE: Record<CourseState, TagTone> = {
  'דורש תשומת לב': 'danger',
  'מאחור בתרגולים': 'warning',
  בקצב: 'neutral',
};
const SAVE_FAILED = 'לא הצלחנו לשמור. נסה שוב.';

function matches(row: CourseRow, filter: FilterKey): boolean {
  if (filter === 'all') return true;
  if (filter === 'exam-month') return row.examThisMonth;
  return row.state === STATE_BY_FILTER[filter];
}

function PracticePopover({ row }: { row: CourseRow }) {
  const [label, setLabel] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();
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

  return (
    <Popover
      label={`דפי תרגול · ${row.name}`}
      triggerVariant="ghost"
      triggerLabel={`${done}/${total}, סגרת ${done} מתוך ${total} דפים ב${row.name}`}
      triggerClassName="w-full max-w-44 justify-between gap-2"
      trigger={
        <>
          <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-fill-strong">
            <span
              className="block h-full rounded-full"
              style={{ width: total ? `${(done / total) * 100}%` : '0%', backgroundColor: row.color }}
            />
          </span>
          <span className="tabular-nums">
            {done}/{total}
          </span>
        </>
      }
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
                <bdi className={`flex-1 ${sheet.done ? 'text-text-muted line-through' : ''}`}>{sheet.label}</bdi>
                <Button
                  variant="ghost"
                  aria-label={`מחק ${sheet.label}`}
                  onClick={() => run(() => deleteSheet(sheet.id))}
                >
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

/** "כל הקורסים": status filter chips with counts, and one row per course. */
export function CoursesTable({ rows }: { rows: CourseRow[] }) {
  const params = useSearchParams();
  const initial = params.get('filter');
  const [filter, setFilter] = useState<FilterKey>(
    FILTERS.some((f) => f.key === initial) ? (initial as FilterKey) : 'all',
  );

  const choose = (key: FilterKey) => {
    setFilter(key);
    const url = new URL(window.location.href);
    if (key === 'all') url.searchParams.delete('filter');
    else url.searchParams.set('filter', key);
    window.history.replaceState(null, '', url);
  };
  const shown = rows.filter((r) => matches(r, filter));

  return (
    <section id="courses" aria-labelledby="courses-heading" className="material flex flex-col gap-4 p-5 scroll-mt-4">
      <h2 id="courses-heading" className="text-lg font-semibold">
        כל הקורסים <span className="text-text-muted tabular-nums">{rows.length}</span>
      </h2>
      <div role="group" aria-label="סינון לפי מצב" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const count = rows.filter((r) => matches(r, f.key)).length;
          const on = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              aria-pressed={on}
              onClick={() => choose(f.key)}
              className={`pressable inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm ${
                on ? 'border-accent bg-accent-bg font-semibold text-accent' : 'border-checkbox-border bg-white'
              }`}
            >
              {f.label} <span className="tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <p className="text-text-muted">אין קורסים במצב הזה.</p>
      ) : (
        <table className="w-full border-collapse text-start max-md:block">
          <thead className="max-md:sr-only">
            <tr className="border-b border-checkbox-border/30 text-sm text-text-muted">
              <th scope="col" className="py-2 text-start font-medium">קורס</th>
              <th scope="col" className="py-2 text-start font-medium">מצב</th>
              <th scope="col" className="py-2 text-start font-medium">ההגשה הבאה</th>
              <th scope="col" className="py-2 text-start font-medium">תרגולים</th>
            </tr>
          </thead>
          <tbody className="max-md:flex max-md:flex-col max-md:gap-3">
            {shown.map((row) => (
              <tr
                key={row.id}
                className="border-b border-checkbox-border/20 last:border-0 max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-2 max-md:rounded-xl max-md:border max-md:bg-white max-md:p-3"
              >
                <td className="py-3 pe-3 max-md:col-span-2 max-md:py-0">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-8 shrink-0 place-items-center rounded-lg text-sm font-semibold text-white"
                      style={{ backgroundColor: row.color }}
                    >
                      {row.name.trim().charAt(0)}
                    </span>
                    <div>
                      <bdi className="block font-semibold">{row.name}</bdi>
                      {row.code ? <span className="text-sm text-text-muted tabular-nums">{row.code}</span> : null}
                    </div>
                  </div>
                </td>
                <td className="py-3 pe-3 max-md:py-0">
                  <Tag tone={STATE_TONE[row.state]}>{row.state}</Tag>
                </td>
                <td className="py-3 pe-3 max-md:col-span-2 max-md:row-start-3 max-md:py-0">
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
                <td className="py-3 max-md:py-0">
                  <PracticePopover row={row} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
