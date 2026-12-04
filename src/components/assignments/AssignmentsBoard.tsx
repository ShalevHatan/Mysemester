'use client';

import { useEffect, useId, useOptimistic, useRef, useState, useTransition, type DragEvent } from 'react';
import { markSeen, setAssignmentStatus } from '@/app/(app)/actions';
import { createStatusQueue, type TaskStatus } from '@/components/home/status-queue';
import { itemMoodleUrl, type TaskCourse } from '@/components/home/TaskRow';
import { Tag } from '@/components/ui/Tag';
import { toast } from '@/components/ui/Toaster';
import { isOverdue, type HomeItem } from '@/domain/assignment-status';
import { formatDue } from '@/domain/format-due';
import { itemFlags, needsSeen } from '@/domain/item-flags';

const COLUMNS: { status: TaskStatus; title: string }[] = [
  { status: 'not_started', title: 'לא התחלתי' },
  { status: 'in_progress', title: 'בעבודה' },
  { status: 'done', title: 'סומנה כהושלמה' },
];
const LABEL: Record<TaskStatus, string> = { not_started: 'לא התחלתי', in_progress: 'בעבודה', done: 'סומנה כהושלמה' };
const SAVE_FAILED = 'לא הצלחנו לשמור. נסה שוב.';

type Change = { id: string; status: TaskStatus };
const apply = (items: HomeItem[], c: Change) => items.map((i) => (i.id === c.id ? { ...i, status: c.status } : i));
const columnOf = (i: HomeItem): TaskStatus => (i.status === 'done' || i.status === 'not_relevant' ? 'done' : i.status === 'in_progress' ? 'in_progress' : 'not_started');

/**
 * "מטלות": a board by the student's own status. A card moves by drag and drop (pointer) or by its
 * status select (keyboard, touch, screen readers): the select is the accessible way, not an
 * afterthought. Saves are optimistic, one queue per item; a failed save moves the card back.
 */
export function AssignmentsBoard({
  items,
  courses,
  connectedAt,
  now,
}: {
  items: HomeItem[];
  courses: TaskCourse[];
  connectedAt: string | null;
  now: number;
}) {
  const [optimistic, addChange] = useOptimistic(items, apply);
  const [, startTransition] = useTransition();
  const [course, setCourse] = useState('');
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);
  const queue = useRef<ReturnType<typeof createStatusQueue>>(null);
  const filterId = useId();
  const byId = new Map(courses.map((c) => [c.id, c]));

  useEffect(() => {
    const ids = items.filter((i) => needsSeen(itemFlags(i, connectedAt))).map((i) => i.id);
    if (ids.length === 0) return;
    const t = setTimeout(() => void markSeen(ids), 1500);
    return () => clearTimeout(t);
  }, [items, connectedAt]);

  const change = (item: HomeItem, status: TaskStatus) => {
    const previous = columnOf(item);
    if (previous === status) return;
    startTransition(async () => {
      addChange({ id: item.id, status });
      const ok = await (queue.current ??= createStatusQueue(setAssignmentStatus)).set(item.id, status);
      if (!ok) toast.error(SAVE_FAILED, { id: 'board-save-failed' });
    });
    toast(`"${item.title}": ${LABEL[status]}`, {
      id: `board-${item.id}`,
      action: { label: 'בטל', onClick: () => change({ ...item, status }, previous) },
    });
  };

  const visible = optimistic.filter((i) => !course || i.course_id === course);

  const onDrop = (e: DragEvent, status: TaskStatus) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData('text/plain');
    const item = optimistic.find((i) => i.id === id);
    if (item) change(item, status);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={filterId} className="flex flex-col gap-1 text-sm font-medium">
          קורס
          <select
            id={filterId}
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            className="min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal on-light"
          >
            <option value="">כל הקורסים</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <p className="pb-3 text-sm text-text-muted">גרירה בין העמודות, או בחירת מצב בכל כרטיס.</p>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const cards = visible.filter((i) => columnOf(i) === col.status);
          return (
            <section
              key={col.status}
              aria-labelledby={`col-${col.status}`}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                setOver(col.status);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
              }}
              onDrop={(e) => onDrop(e, col.status)}
              data-over={over === col.status ? '' : undefined}
              className="material flex min-h-40 flex-col gap-3 p-4 data-[over]:outline-2 data-[over]:outline-accent data-[over]:outline-dashed"
            >
              <h2 id={`col-${col.status}`} className="flex items-baseline justify-between text-card">
                {col.title}
                <span className="text-sm tabular-nums text-text-muted">{cards.length}</span>
              </h2>
              {cards.length === 0 ? <p className="text-sm text-text-muted">אין כרטיסים.</p> : null}
              <ul className="flex flex-col gap-2">
                {cards.map((item) => {
                  const c = byId.get(item.course_id);
                  const url = itemMoodleUrl(item, c);
                  const flags = itemFlags(item, connectedAt);
                  const late = col.status !== 'done' && isOverdue(item, now);
                  return (
                    <li
                      key={item.id}
                      data-card={item.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', item.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDragging(item.id);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      className={`flex cursor-grab flex-col gap-2 rounded-xl border border-separator bg-white p-3 active:cursor-grabbing ${dragging === item.id ? 'opacity-50' : ''}`}
                    >
                      <p className="font-medium">
                        {url ? (
                          <a href={url} target="_blank" rel="noopener noreferrer" className="underline decoration-separator decoration-2 underline-offset-4 hover:decoration-current">
                            <bdi>{item.title}</bdi>
                            <span className="sr-only"> (נפתח ב־Moodle בחלון חדש)</span>
                          </a>
                        ) : (
                          <bdi>{item.title}</bdi>
                        )}
                        {flags.isNew ? (
                          <>
                            {' '}
                            <Tag tone="accent">חדש</Tag>
                          </>
                        ) : null}
                        {late ? (
                          <>
                            {' '}
                            <Tag tone="danger">באיחור</Tag>
                          </>
                        ) : null}
                        {flags.movedFrom ? (
                          <>
                            {' '}
                            <Tag tone="warning">המועד השתנה</Tag>
                          </>
                        ) : null}
                      </p>
                      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-text-muted">
                        {c ? (
                          <span className="inline-flex items-center gap-1.5">
                            <span aria-hidden="true" className="inline-block size-2.5 rounded-full" style={{ backgroundColor: c.color }} />
                            <bdi>{c.name}</bdi>
                          </span>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {item.kind === 'quiz_close' ? 'בוחן · ' : item.kind === 'task' ? 'משימה · ' : ''}
                          {formatDue(item.due_at, item.due_has_time)}
                        </span>
                      </p>
                      <label className="flex items-center gap-2 text-sm">
                        <span className="text-text-muted">מצב</span>
                        <select
                          aria-label={`מצב: ${item.title}`}
                          value={columnOf(item)}
                          onChange={(e) => change(item, e.target.value as TaskStatus)}
                          className="min-h-11 flex-1 rounded-md border border-checkbox-border bg-white px-2"
                        >
                          {COLUMNS.map((o) => (
                            <option key={o.status} value={o.status}>
                              {o.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
