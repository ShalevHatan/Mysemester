'use client';

import Link from 'next/link';
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from 'react';
import { markSeen, setAssignmentStatus } from '@/app/(app)/actions';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { toast } from '@/components/ui/Toaster';
import { homeGroups, type HomeItem } from '@/domain/assignment-status';
import { formatDue } from '@/domain/format-due';
import { itemFlags, needsSeen } from '@/domain/item-flags';
import { isStale } from '@/lib/sync/freshness';
import { ManualItemDialog, type ManualItemValue } from './ManualItemDialog';
import { TASKS_ANCHOR } from './PageHeader';
import { PreConnectionList } from './PreConnectionList';
import { createStatusQueue, type TaskStatus } from './status-queue';
import { itemMoodleUrl, TaskRow, type TaskCourse } from './TaskRow';

export type { TaskCourse } from './TaskRow';

export type TasksCardProps = {
  /** Open items, plus recently done ones (for "הושלמו"). */
  items: HomeItem[];
  courses: TaskCourse[];
  /** The Moodle source, or null when none is connected. */
  source: { lastSuccessAt: string | null; lastErrorCode: string | null } | null;
  /** When Moodle was connected: items synced later than the first sync can be "חדש". */
  connectedAt?: string | null;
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
const DONE_BOXES = '[data-done-list] [role="checkbox"]';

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
export function TasksCard({ items, courses, source, connectedAt = null, loadFailed, now }: TasksCardProps) {
  const [optimistic, addChange] = useOptimistic(items, applyChange);
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set());
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<ManualItemValue | null>(null);
  // Pending while any save runs: the card says so in data-pending (and tests wait on it).
  const [saving, startTransition] = useTransition();
  const queue = useRef<ReturnType<typeof createStatusQueue>>(null);
  // Checks still fading out (not sent yet), with the item they will mark done.
  const fading = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; item: HomeItem }>());
  const focusAfter = useRef<{ scope: string; index: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const doneButtonRef = useRef<HTMLButtonElement>(null);
  const doneListId = useId();

  const getQueue = () => (queue.current ??= createStatusQueue(setAssignmentStatus));

  // Items shown with "חדש" or "המועד השתנה" are marked seen once they had a moment on screen.
  useEffect(() => {
    const ids = items.filter((i) => needsSeen(itemFlags(i, connectedAt))).map((i) => i.id);
    if (ids.length === 0) return;
    const timer = setTimeout(() => void markSeen(ids), 1500);
    return () => clearTimeout(timer);
  }, [items, connectedAt]);

  useEffect(() => {
    const pending = fading.current;
    // A check still fading out is sent at once when the card goes away: on unmount (or when a
    // navigation hides the page) and, best effort, when the document itself is unloaded.
    const flush = () => {
      for (const [id, { timer }] of pending) {
        clearTimeout(timer);
        void getQueue().set(id, 'done');
      }
      pending.clear();
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  // A toggled row that had focus moves to another list: focus the box that took its place
  // (or "הושלמו (N)", or the card title), never <body>.
  useEffect(() => {
    const target = focusAfter.current;
    const root = cardRef.current;
    if (target === null || !root) return;
    focusAfter.current = null;
    const boxes = root.querySelectorAll<HTMLElement>(target.scope);
    const next = boxes[Math.min(target.index, boxes.length - 1)] ?? doneButtonRef.current ?? root.querySelector<HTMLElement>('h2');
    next?.focus();
  }, [optimistic]);

  /** If the row's box has focus (keyboard, mouse or screen reader), remember where it was. */
  const keepFocus = (id: string) => {
    const row = cardRef.current?.querySelector<HTMLElement>(`[data-task-id="${id}"]`);
    const box = row?.querySelector<HTMLElement>('[role="checkbox"]');
    if (!row || !box || document.activeElement !== box) return;
    const scope = row.closest('[data-done-list]') ? DONE_BOXES : OPEN_BOXES;
    const index = [...(cardRef.current?.querySelectorAll<HTMLElement>(scope) ?? [])].indexOf(box);
    focusAfter.current = { scope, index: Math.max(index, 0) };
  };

  const change = (id: string, status: TaskStatus) => {
    startTransition(async () => {
      addChange({ id, status });
      const ok = await getQueue().set(id, status);
      if (!ok) toast.error(SAVE_FAILED, { id: 'status-save-failed' });
    });
  };

  const markDone = (item: HomeItem) => {
    const previous: TaskStatus = item.status === 'in_progress' ? 'in_progress' : 'not_started';
    keepFocus(item.id);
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
    const pending = fading.current.get(item.id);
    if (!checked) {
      if (pending) {
        // Unchecked again while fading out: nothing was sent, so nothing to undo.
        clearTimeout(pending.timer);
        fading.current.delete(item.id);
        setLeavingFor(item.id, false);
        return;
      }
      toast.dismiss(`done-${item.id}`);
      keepFocus(item.id);
      change(item.id, 'not_started');
      return;
    }
    if (viaKeyboard) {
      // No motion from the keyboard: the row moves at once.
      markDone(item);
      return;
    }
    setLeavingFor(item.id, true);
    fading.current.set(item.id, {
      item,
      timer: setTimeout(() => {
        fading.current.delete(item.id);
        markDone(item);
        setLeavingFor(item.id, false);
      }, LEAVE_MS),
    });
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
  const hasLinks = [...g.overdue, ...g.today, ...g.week].some((i) => itemMoodleUrl(i, names.get(i.course_id)) !== null);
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
      flags={itemFlags(item, connectedAt)}
      onToggle={(checked, viaKeyboard) => onToggle(item, checked, viaKeyboard)}
      onStatus={(status) => change(item.id, status)}
      menuExtra={
        item.source === 'manual'
          ? (close) => (
              <button
                type="button"
                onClick={() => {
                  close();
                  setEditing({ id: item.id, kind: item.kind, title: item.title, courseId: item.course_id, dueAt: item.due_at, dueHasTime: item.due_has_time, topic: item.topic ?? null });
                }}
                className="pressable flex min-h-11 items-center rounded-lg px-3 text-start"
              >
                ערוך
              </button>
            )
          : undefined
      }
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
        {hasLinks ? <p className="-mt-2 text-sm text-text-muted">שם מטלה נפתח ב־Moodle. ייתכן שתתבקש להתחבר למודל.</p> : null}

        <div data-open-tasks="" className="flex flex-col gap-4">
          {groups.length === 0 ? <p className="text-text-muted">אין מטלות פתוחות השבוע.</p> : null}
          {groups.map((group) => (
            <section key={group.key} id={`${TASKS_ANCHOR}-${group.key}`} aria-labelledby={`${doneListId}-${group.key}`} className="flex scroll-mt-4 flex-col">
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
              <ul id={doneListId} data-done-list="" className="divide-y divide-separator">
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
      <ManualItemDialog
        key={editing?.id ?? 'none'}
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        courses={courses.map((c) => ({ id: c.id, name: c.name }))}
        item={editing}
      />
    </div>
  );
}
