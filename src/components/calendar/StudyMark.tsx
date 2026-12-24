'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { markAllocation, suggestMakeup, unmarkAllocation, type CalendarResult, type MakeupSlot } from '@/app/(app)/calendar/actions';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { toast } from '@/components/ui/Toaster';
import { hasStarted, slotText } from '@/domain/calendar';
import type { Makeup, StudyOutcome } from '@/domain/calendar-view';
import { shortDate } from './calendar-parts';

/** One study time, as much of it as marking needs. */
export type MarkItem = { id: string; title: string; day: string; start: string | null; outcome: StudyOutcome; makeup: Makeup | null };

const MARK_FAILED = 'לא הצלחנו לשמור. נסה שוב.';
export const MAKEUP_MARKED = 'ההשלמה כבר סומנה. בטל קודם את הסימון שלה.';
const TAKEN = 'הזמן הזה נתפס בינתיים. בחר זמן אחר.';
const MARKED_TEXT = { done: 'סומן: למדתי', missed: 'סומן: לא הספקתי' } as const;
const SMALL = 'px-3 text-sm';

/** The mark in words: "למדתי", "לא הספקתי", or with a make-up "לא הספקתי · הועבר לחמישי 24.12, 14:15" (read from the make-up itself). */
export function outcomeText(outcome: 'done' | 'missed', makeup: Makeup | null): string {
  if (outcome === 'done') return 'למדתי';
  return makeup ? `לא הספקתי · הועבר ל${slotText(makeup.day, makeup.start)}` : 'לא הספקתי';
}

/** The mark with its icon: never by color alone. */
export function OutcomeLabel({ outcome, makeup, className = '' }: { outcome: 'done' | 'missed'; makeup: Makeup | null; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${outcome === 'done' ? 'font-medium text-accent' : 'text-text-muted'} ${className}`}>
      <Icon name={outcome === 'done' ? 'check' : 'close'} className="size-4 shrink-0" />
      <span>{outcomeText(outcome, makeup)}</span>
    </span>
  );
}

/** The toast after a mark, with "בטל" that takes it back (and the make-up with it). */
export function toastMarked(id: string, outcome: 'done' | 'missed') {
  // One message per study time: a newer one takes the older one's place, so a "בטל" left on screen never undoes a later mark.
  toast(MARKED_TEXT[outcome], {
    id: markToast(id),
    action: {
      label: 'בטל',
      onClick: async () => {
        const r = await unmarkAllocation(id).catch((): CalendarResult => ({ ok: false, failed: true }));
        toast(r.ok ? 'הסימון בוטל' : r.makeupMarked ? MAKEUP_MARKED : MARK_FAILED);
      },
    },
  });
}
export const markToast = (id: string) => `mark-${id}`;

/**
 * "למדתי" / "לא הספקתי" on one study time that has started, and "בטל" once it is marked.
 * "לא הספקתי" first asks "מתי להשלים?" in the same place and saves nothing yet: up to three free
 * times (worked out on the server at the press), "לבחור זמן אחר" (`onPickOther`: the study time
 * dialog, day and hour only), "בלי להשלים", or "ביטול".
 * After a mark or its undo, focus moves to the button that took the pressed one's place, and the
 * change is announced. `onMarked` (the calendar's dialog) is told instead, and closes.
 */
export function StudyMark({
  item,
  now,
  today,
  onPickOther,
  onMarked,
  onUnmarked,
  undoLabel = 'בטל',
}: {
  item: MarkItem;
  /** From useNow; null until the page is live. */
  now: number | null;
  /** Only today's rows say "עוד לא התחיל". */
  today?: string;
  onPickOther: () => void;
  onMarked?: (outcome: 'done' | 'missed') => void;
  /** The calendar's dialog: told when the mark was taken back. */
  onUnmarked?: () => void;
  undoLabel?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const [choosing, setChoosing] = useState(false);
  const [slots, setSlots] = useState<MakeupSlot[] | 'loading' | 'failed'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [pending, startTransition] = useTransition();
  const { outcome } = item;

  // After the buttons changed: focus the first one that is there now. A beat later, so a dialog that is closing has let go of the page.
  useEffect(() => {
    if (pending) return;
    const id = setTimeout(() => {
      const lost = document.activeElement === document.body || !document.activeElement?.isConnected;
      if (!moveFocus.current && !(lost && root.current?.dataset.touched)) return;
      moveFocus.current = false;
      root.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    }, 0);
    return () => clearTimeout(id);
  }, [outcome, choosing, pending]);

  const run = (action: () => Promise<CalendarResult>, done: () => void, taken?: () => void) => {
    if (pending) return;
    setError(null);
    if (root.current) root.current.dataset.touched = 'true';
    startTransition(async () => {
      // Offline, the call itself throws: the state stays as it was.
      const r = await action().catch((): CalendarResult => ({ ok: false, failed: true }));
      moveFocus.current = true;
      if (r.ok) done();
      else if (r.makeupMarked) setError(MAKEUP_MARKED);
      else if (r.conflicts && taken) taken();
      else setError(MARK_FAILED);
    });
  };
  const mark = (to: 'done' | 'missed', makeup: MakeupSlot | null = null) =>
    run(
      () => markAllocation(item.id, to, makeup),
      () => {
        setChoosing(false);
        setSaid(MARKED_TEXT[to]);
        onMarked?.(to);
      },
      () => {
        setError(TAKEN);
        search();
      },
    );
  const search = () => {
    setSlots('loading');
    suggestMakeup(item.id).then(
      (r) => setSlots(r.ok ? r.slots : 'failed'),
      () => setSlots('failed'),
    );
  };
  const ask = () => {
    setError(null);
    moveFocus.current = true;
    setChoosing(true);
    search();
  };
  const back = () => {
    setError(null);
    moveFocus.current = true;
    setChoosing(false);
  };
  const name = <span className="sr-only">: {item.title}</span>;

  let body = null;
  if (outcome) {
    body = (
      <>
        <OutcomeLabel outcome={outcome} makeup={item.makeup} className="text-sm" />
        <Button variant="ghost" className={SMALL} disabled={pending} onClick={() =>
            run(
              () => unmarkAllocation(item.id),
              () => {
                setSaid('הסימון בוטל');
                onUnmarked?.();
              },
            )
          }>
          {undoLabel}
          <span className="sr-only">: {outcomeText(outcome, null)}, {item.title}</span>
        </Button>
        {undoLabel !== 'בטל' && item.makeup ? <span className="text-sm text-text-muted">ההשלמה ב-{shortDate(item.makeup.day)} תוסר</span> : null}
      </>
    );
  } else if (now === null || !hasStarted(item, new Date(now))) {
    body = now !== null && item.day === today ? <span className="text-sm text-text-muted">עוד לא התחיל</span> : null;
  } else if (choosing) {
    body = (
      <div role="group" aria-label={`מתי להשלים? ${item.title}`} aria-busy={pending || slots === 'loading'} className="flex w-full flex-col gap-2">
        <p className="text-sm font-semibold">מתי להשלים?</p>
        {slots === 'loading' ? <p className="text-sm text-text-muted">מחפש זמן פנוי…</p> : null}
        {slots === 'failed' ? (
          <p role="alert" className="text-sm font-medium text-danger">
            לא הצלחנו לחפש זמן פנוי. נסה שוב.
          </p>
        ) : null}
        {Array.isArray(slots) && slots.length === 0 ? <p className="text-sm text-text-muted">לא נמצא זמן פנוי בשבוע הקרוב.</p> : null}
        <div className="flex flex-wrap gap-2">
          {Array.isArray(slots)
            ? slots.map((s) => (
                <Button key={s.day} className={`${SMALL} tabular-nums`} disabled={pending} onClick={() => mark('missed', s)}>
                  {slotText(s.day, s.start)}
                </Button>
              ))
            : null}
          <Button className={SMALL} disabled={pending} onClick={onPickOther}>
            לבחור זמן אחר
          </Button>
          <Button className={SMALL} disabled={pending} onClick={() => mark('missed')}>
            בלי להשלים
          </Button>
          <Button variant="ghost" className={SMALL} disabled={pending} onClick={back}>
            ביטול
          </Button>
        </div>
      </div>
    );
  } else {
    body = (
      <>
        <Button className={SMALL} disabled={pending} onClick={() => mark('done')}>
          למדתי{name}
        </Button>
        <Button className={SMALL} disabled={pending} onClick={ask}>
          לא הספקתי{name}
        </Button>
      </>
    );
  }

  return (
    <div ref={root} className="flex flex-wrap items-center gap-x-2 gap-y-1" aria-busy={pending}>
      {body}
      {error ? (
        <p role="alert" className="w-full text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
      <span role="status" className="sr-only">
        {said}
      </span>
    </div>
  );
}
