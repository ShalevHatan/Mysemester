'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type FormEvent } from 'react';
import { setItemTarget } from '@/app/(app)/actions';
import { addSheet, deleteSheet, setSheetTarget, toggleSheet } from '@/app/(app)/practice-actions';
import { TargetField } from '@/components/courses/CourseRecordParts';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { FilterChip } from '@/components/ui/FilterChip';
import { Tag } from '@/components/ui/Tag';
import { toast } from '@/components/ui/Toaster';
import type { DisplayStatus } from '@/domain/assignment-status';

export type ItemTaskRow = {
  type: 'assignment' | 'quiz';
  id: string;
  title: string;
  /** The item's page in Moodle, when there is one. */
  url: string | null;
  /** "רביעי 2.12, 23:59 · לפי Moodle" */
  due: string;
  status: DisplayStatus;
  targetDate: string | null;
};
export type SheetTaskRow = { type: 'sheet'; id: string; label: string; topic: string | null; targetDate: string | null };
export type TaskRow = ItemTaskRow | SheetTaskRow;

type Filter = 'all' | 'assignments' | 'sheets';

const TYPE_LABEL: Record<TaskRow['type'], string> = { assignment: 'מטלה', quiz: 'בוחן', sheet: 'תרגול' };
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'הכול' },
  { key: 'assignments', label: 'מטלות' },
  { key: 'sheets', label: 'תרגולים' },
];

/** What the row is, said in words on every row. */
function TypeTag({ type }: { type: TaskRow['type'] }) {
  return <span className="inline-flex w-14 shrink-0 justify-center rounded-md border border-checkbox-border px-1.5 py-0.5 text-sm font-medium">{TYPE_LABEL[type]}</span>;
}

/**
 * "משימות": the course's open assignments, quizzes and practice sheets in one list, each row
 * tagged with its type, with quick filters above it. Under the list: add a sheet, and the
 * collapsed "הושלמו" with done items and closed sheets.
 */
export function CourseTasks({ courseId, open, done }: { courseId: string; open: TaskRow[]; done: TaskRow[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>('all');
  const [label, setLabel] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const id = useId();

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    start(async () => {
      const r = await addSheet(courseId, label, requestId);
      if (r.error) {
        toast.error('לא הצלחנו להוסיף. נסה שוב.');
        return;
      }
      setLabel('');
      setRequestId(crypto.randomUUID());
      router.refresh();
    });
  };
  const toggle = (sheetId: string, checked: boolean) =>
    start(async () => {
      const r = await toggleSheet(sheetId, checked);
      if (r.error) toast.error('לא הצלחנו לשמור. נסה שוב.');
      router.refresh();
    });
  const remove = (sheet: { id: string; label: string }) => {
    setHidden((h) => new Set(h).add(sheet.id));
    let settled = false;
    const commit = () => {
      if (settled) return;
      settled = true;
      void deleteSheet(sheet.id).then(() => router.refresh());
    };
    toast(`"${sheet.label}" נמחק`, {
      action: {
        label: 'בטל',
        onClick: () => {
          settled = true;
          setHidden((h) => {
            const n = new Set(h);
            n.delete(sheet.id);
            return n;
          });
        },
      },
      onAutoClose: commit,
      onDismiss: commit,
    });
  };

  const visible = (rows: TaskRow[]) => rows.filter((r) => !hidden.has(r.id));
  const openRows = visible(open);
  const doneRows = visible(done);
  const sheets = openRows.filter((r) => r.type === 'sheet').length;
  const counts: Record<Filter, number> = { all: openRows.length, assignments: openRows.length - sheets, sheets };
  const matches = (r: TaskRow) => filter === 'all' || (filter === 'sheets') === (r.type === 'sheet');
  const shown = openRows.filter(matches);

  const row = (r: TaskRow, isDone: boolean) =>
    r.type === 'sheet' ? (
      <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <TypeTag type={r.type} />
        <Checkbox checked={isDone} label={`סגור: ${r.label}`} hideLabel onCheckedChange={(c) => toggle(r.id, c)} />
        <span className="flex min-w-48 flex-1 flex-col">
          <bdi className={isDone ? 'text-text-muted line-through' : 'font-medium'}>{r.label}</bdi>
          {r.topic ? <bdi className="text-sm text-text-muted">{r.topic}</bdi> : null}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {!isDone ? <TargetField label={r.label} value={r.targetDate} onSave={(day) => setSheetTarget(r.id, day)} /> : null}
          <Button variant="ghost" aria-label={`מחק ${r.label}`} onClick={() => remove(r)}>
            מחק
          </Button>
        </span>
      </li>
    ) : (
      <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <TypeTag type={r.type} />
        <span className="flex min-w-48 flex-1 flex-col">
          {r.url ? (
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="font-medium underline decoration-separator decoration-2 underline-offset-4 hover:decoration-current">
              <bdi>{r.title}</bdi>
              <span className="sr-only"> (נפתח ב־Moodle בחלון חדש)</span>
            </a>
          ) : (
            <bdi className="font-medium">{r.title}</bdi>
          )}
          <span className="text-sm tabular-nums text-text-muted">{r.due}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {!isDone ? <TargetField label={r.title} value={r.targetDate} onSave={(day) => setItemTarget(r.id, day)} /> : null}
          <Tag tone={r.status === 'עבר המועד, לא סומנה' ? 'danger' : r.status === 'בעבודה' ? 'accent' : 'neutral'}>{r.status}</Tag>
        </span>
      </li>
    );

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="סינון לפי סוג" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <FilterChip key={f.key} label={f.label} count={counts[f.key]} on={filter === f.key} onPress={() => setFilter(f.key)} />
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="text-text-muted">{openRows.length === 0 ? 'אין משימות פתוחות.' : 'אין משימות פתוחות מהסוג הזה.'}</p>
      ) : (
        <ul aria-label="משימות פתוחות" className="flex flex-col divide-y divide-separator">
          {shown.map((r) => row(r, false))}
        </ul>
      )}

      <form onSubmit={add} className="flex items-end gap-2">
        <label htmlFor={id} className="flex max-w-sm flex-1 flex-col gap-1 text-sm font-medium">
          דף חדש
          <input
            id={id}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="דף 5"
            maxLength={120}
            className="min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal"
          />
        </label>
        <Button type="submit" variant="primary" disabled={pending || !label.trim()}>
          הוסף
        </Button>
      </form>

      {doneRows.length > 0 ? (
        <details>
          <summary className="pressable inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">הושלמו ({doneRows.length})</summary>
          <ul aria-label="משימות שהושלמו" className="flex flex-col divide-y divide-separator">
            {doneRows.map((r) => row(r, true))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
