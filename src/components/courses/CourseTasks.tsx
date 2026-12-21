'use client';

import { useState } from 'react';
import { setItemTarget } from '@/app/(app)/actions';
import { TargetField } from '@/components/courses/CourseRecordParts';
import { FilterChip } from '@/components/ui/FilterChip';
import { Tag } from '@/components/ui/Tag';
import type { DisplayStatus } from '@/domain/assignment-status';

/** A row of the course's tasks, with its texts ready to show. */
export type TaskRow = {
  type: 'assignment' | 'quiz' | 'task';
  id: string;
  title: string;
  /** The item's page in Moodle, when there is one. */
  url: string | null;
  /** "רביעי 2.12, 23:59 · לפי Moodle" */
  due: string;
  status: DisplayStatus;
  targetDate: string | null;
};

type Filter = 'all' | 'assignment' | 'quiz';
/** A task the student set counts with the assignments. */
const group = (r: TaskRow): Exclude<Filter, 'all'> => (r.type === 'quiz' ? 'quiz' : 'assignment');

const TYPE_LABEL: Record<TaskRow['type'], string> = { assignment: 'מטלה', quiz: 'בוחן', task: 'משימה' };
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'הכול' },
  { key: 'assignment', label: 'מטלות' },
  { key: 'quiz', label: 'בחנים' },
];

/** What the row is, said in words on every row. */
function TypeTag({ type }: { type: TaskRow['type'] }) {
  return <span className="inline-flex w-14 shrink-0 justify-center rounded-md border border-checkbox-border px-1.5 py-0.5 text-sm font-medium">{TYPE_LABEL[type]}</span>;
}

/**
 * "משימות": the course's open assignments and quizzes in one list, each row tagged with its
 * type, with quick filters above it. Under the list: the collapsed "הושלמו" with done items.
 */
export function CourseTasks({ open, done }: { open: TaskRow[]; done: TaskRow[] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const quizzes = open.filter((r) => r.type === 'quiz').length;
  const counts: Record<Filter, number> = { all: open.length, assignment: open.length - quizzes, quiz: quizzes };
  const shown = open.filter((r) => filter === 'all' || group(r) === filter);
  const row = (r: TaskRow, isDone: boolean) => (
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
        <p className="text-text-muted">{open.length === 0 ? 'אין משימות פתוחות.' : 'אין משימות פתוחות מהסוג הזה.'}</p>
      ) : (
        <ul aria-label="משימות פתוחות" className="flex flex-col divide-y divide-separator">
          {shown.map((r) => row(r, false))}
        </ul>
      )}

      {done.length > 0 ? (
        <details>
          <summary className="pressable inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">הושלמו ({done.length})</summary>
          <ul aria-label="משימות שהושלמו" className="flex flex-col divide-y divide-separator">
            {done.map((r) => row(r, true))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
