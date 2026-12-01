'use client';

import Link from 'next/link';
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from 'react';
import { setAssignmentStatus } from '@/app/(app)/actions';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/ui/Toaster';
import { homeGroups, type HomeItem } from '@/domain/assignment-status';
import { formatDue } from '@/domain/format-due';
import { isStale } from '@/lib/sync/freshness';
import { PreConnectionList } from './PreConnectionList';
import { createStatusQueue, type TaskStatus } from './status-queue';
import { TaskRow, type TaskCourse } from './TaskRow';

export type { TaskCourse } from './TaskRow';

export type TasksCardProps = {
  /** Open items, plus recently done ones (for "הושלמו"). */
  items: HomeItem[];
  courses: TaskCourse[];
  /** The Moodle source, or null when none is connected. */
  source: { lastSuccessAt: string | null; lastErrorCode: string | null } | null;
  /** A query failed: say so instead of showing an empty card. */
  loadFailed: boolean;
  /** The server's render time: groups are computed against it on both sides. */
  now: number;
};

const TITLE = 'מה על הפרק';
const SAVE_FAILED = 'לא הצלחנו לשמור. נסה שוב.';
/** --dur-ui: the row fades out, then moves to "הושלמו". */
const LEAVE_MS = 200;
const OPEN_BOXES = '[data-open-tasks] [role="checkbox"]';

type Change = { id: string; status: TaskStatus };
const applyChange = (items: HomeItem[], { id, status }: Change) =>
  items.map((i) => (i.id === id ? { ...i, status } : i));

const connectLink = (
  <Link href="/settings/sources" className="font-medium text-accent underline underline-offset-4">
    חבר את המודל
  </Link>
);

/**
 * "מה על הפרק": overdue, today and this week, a collapsed "הושלמו (N)" and the items from before
 * connecting. A check is optimistic; each item's saves go through one queue, so the last
 * click wins, and a failed save reverts and says so.
 */
export function TasksCard({ items, courses, source, loadFailed, now }: TasksCardProps) {
  const [optimistic, addChange] = useOptimistic(items, applyChange);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set());
  const [showDone, setShowDone] = useState(false);
  // Pending while any save runs: the card says so in data-pending (and tests wait on it).
  const [saving, startTransition] = useTransition();
  const queue = useRef<ReturnType<typeof createStatusQueue>>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const focusAfter = useRef<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const doneButtonRef = useRef<HTMLButtonElement>(null);
  const doneListId = useId();

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  // After a keyboard check moved a row away, focus the box that took its place.
  useEffect(() => {
    const index = focusAfter.current;
    const root = cardRef.current;
    if (index === null || !root) return;
    focusAfter.current = null;
    const boxes = root.querySelectorAll<HTMLElement>(OPEN_BOXES);
    const next = boxes[Math.min(index, boxes.length - 1)] ?? doneButtonRef.current ?? root.querySelector<HTMLElement>('h2');
    next?.focus();
  }, [optimistic]);

  const change = (id: string, status: TaskStatus) => {
    startTransition(async () => {
      addChange({ id, status });
      queue.current ??= createStatusQueue(setAssignmentStatus);
      const ok = await queue.current.set(id, status);
      if (!ok) toast.error(SAVE_FAILED, { id: 'status-save-failed' });
    });
  };

  const markDone = (item: HomeItem) => {
    const previous: TaskStatus = item.status === 'in_progress' ? 'in_progress' : 'not_started';
    change(item.id, 'done');
    toast('סומנה כהושלמה', {
      id: `done-${item.id}`,
      action: { label: 'בטל', onClick: () => change(item.id, previous) },
    });
  };

  const setLeavingFor = (id: string, on: boolean) =>
    setLeaving((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const onToggle = (item: HomeItem, checked: boolean, viaKeyboard: boolean) => {
    const timer = timers.current.get(item.id);
    if (!checked) {
      if (timer) {
        // Unchecked again while fading out: nothing was sent, so nothing to undo.
        clearTimeout(timer);
        timers.current.delete(item.id);
        setLeavingFor(item.id, false);
        return;
      }
      toast.dismiss(`done-${item.id}`);
      change(item.id, 'not_started');
      return;
    }
    if (viaKeyboard) {
      // No motion from the keyboard: the row moves at once and focus stays in the list.
      const boxes = [...(cardRef.current?.querySelectorAll<HTMLElement>(OPEN_BOXES) ?? [])];
      const index = boxes.indexOf(document.activeElement as HTMLElement);
      focusAfter.current = index >= 0 ? index : null;
      markDone(item);
      return;
    }
    setLeavingFor(item.id, true);
    timers.current.set(
      item.id,
      setTimeout(() => {
        timers.current.delete(item.id);
        markDone(item);
        setLeavingFor(item.id, false);
      }, LEAVE_MS),
    );
  };

  if (loadFailed) {
    return (
      <Card title={TITLE}>
        <p role="alert" className="text-danger">
          לא הצלחנו לטעון את המטלות. נסה לרענן את הדף.
        </p>
      </Card>
    );
  }

  const g = homeGroups(optimistic, now);
  const names = new Map(courses.map((c) => [c.id, c]));
  const groups = [
    { key: 'overdue', title: 'באיחור', items: g.overdue },
    { key: 'today', title: 'היום', items: g.today },
    { key: 'week', title: 'השבוע', items: g.week },
  ].filter((group) => group.items.length > 0);

  const row = (item: HomeItem, overdue: boolean) => (
    <TaskRow
      key={item.id}
      item={item}
      course={names.get(item.course_id)}
      checked={item.status === 'done' || item.status === 'not_relevant' || leaving.has(item.id)}
      leaving={leaving.has(item.id)}
      overdue={overdue}
      onToggle={(checked, viaKeyboard) => onToggle(item, checked, viaKeyboard)}
      onStatus={(status) => change(item.id, status)}
    />
  );

  return (
    <div ref={cardRef} data-tasks-card="" data-pending={saving ? '' : undefined}>
      <Card title={TITLE}>
        {source ? (
          <p className="-mt-2 text-sm text-text-muted">
            {source.lastSuccessAt ? `עודכן לאחרונה: ${formatDue(source.lastSuccessAt)}` : 'עדיין לא סונכרן'}
            {isStale(source.lastSuccessAt, source.lastErrorCode, now, 'moodle') ? (
              <span className="font-medium text-foreground"> · המידע עשוי להיות מיושן</span>
            ) : null}
          </p>
        ) : (
          <p className="-mt-2 text-sm">המודל לא מחובר. {connectLink}</p>
        )}

        <div data-open-tasks="" className="flex flex-col gap-4">
          {groups.length === 0 ? <p className="text-text-muted">אין מטלות פתוחות השבוע.</p> : null}
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`${doneListId}-${group.key}`} className="flex flex-col">
              <h3 id={`${doneListId}-${group.key}`} className={`text-sm font-semibold ${group.key === 'overdue' ? 'text-danger' : 'text-text-muted'}`}>
                {group.title}
              </h3>
              <ul className="divide-y divide-separator">{group.items.map((item) => row(item, group.key === 'overdue'))}</ul>
            </section>
          ))}
        </div>

        {g.done.length > 0 ? (
          <div className="flex flex-col gap-1">
            <Button
              ref={doneButtonRef}
              variant="ghost"
              aria-expanded={showDone}
              aria-controls={showDone ? doneListId : undefined}
              onClick={() => setShowDone((v) => !v)}
              className="self-start px-2 text-sm"
            >
              {`הושלמו (${g.done.length})`}
            </Button>
            {showDone ? (
              <ul id={doneListId} className="divide-y divide-separator">
                {g.done.map((item) => row(item, false))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {g.preConnection.length > 0 ? (
          <div data-open-tasks="">
            <PreConnectionList count={g.preConnection.length}>
              {g.preConnection.map((item) => row(item, false))}
            </PreConnectionList>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
