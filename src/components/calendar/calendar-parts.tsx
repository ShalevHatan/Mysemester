'use client';

import Link from 'next/link';
import { useTransition, type CSSProperties } from 'react';
import { restoreSession } from '@/app/(app)/calendar/actions';
import { toast } from '@/components/ui/Toaster';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { DAY_LETTERS, DAY_NAMES, MONTH_NAMES, spokenRange } from '@/domain/calendar';
import type { CalendarEvent, HiddenSession } from '@/domain/calendar-view';

/** A course and its color, for the calendar's legend. */
export type CourseLegend = { id: string; name: string; color: string };

export { DAY_LETTERS, DAY_NAMES, MONTH_NAMES };
/** Each kind of event in a word, for its spoken name (eventLabel). */
export const KIND_LABEL: Record<CalendarEvent['kind'], string> = {
  session: 'שיעור',
  exam: 'מבחן',
  block: 'זמן תפוס',
  study: 'למידה',
  due: 'מועד',
};

/** "2026-12-01" -> "1.12". */
export const shortDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${m}`;
};
/** 0 (Sunday) to 6. Read at noon UTC, so the day never slips. */
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
/** The Hebrew weekday of a day: its name ("ראשון") or its letter ("א׳"). */
export const dayName = (day: string) => DAY_NAMES[weekday(day)];
export const dayLetter = (day: string) => DAY_LETTERS[weekday(day)];

/**
 * How each kind of event is drawn. Classes and sessions, study time and due dates carry their
 * course's color (set with `eventColor` on the same element): a light tint of it with a strip on
 * the inline-start edge. Study time is dashed (a plan, not a fixed class); a due date is white
 * with the colored frame. Exams keep the warning color and busy blocks stay grey.
 * Every class is written out in full so Tailwind finds it.
 */
export const EVENT_TONE: Record<CalendarEvent['kind'], string> = {
  session:
    'border border-s-[3px] border-[color:color-mix(in_srgb,var(--ev)_55%,white)] border-s-[color:var(--ev)] bg-[color:color-mix(in_srgb,var(--ev)_26%,white)]',
  study:
    'border border-dashed border-s-[3px] border-[color:color-mix(in_srgb,var(--ev)_60%,white)] border-s-[color:var(--ev)] bg-[color:color-mix(in_srgb,var(--ev)_12%,white)]',
  due: 'border border-s-[3px] border-[color:color-mix(in_srgb,var(--ev)_60%,white)] border-s-[color:var(--ev)] bg-white',
  exam: 'border border-warning/40 bg-warning-bg',
  block: 'border border-control-border/40 bg-fill-strong bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(16,40,48,0.05)_6px_12px)]',
};

/** Study time marked "לא הספקתי": the same shape, dimmed by its fill and frame; the text keeps its contrast (no opacity). */
export const EVENT_MISSED =
  'border border-dashed border-s-[3px] border-control-border border-s-[color:color-mix(in_srgb,var(--ev)_45%,white)] bg-fill text-text-muted';
/** How an event is drawn: by its kind, and study time that was missed by that. */
export const eventTone = (e: Pick<CalendarEvent, 'kind' | 'outcome'>) => (e.outcome === 'missed' ? EVENT_MISSED : EVENT_TONE[e.kind]);

/** The icon of a mark ("למדתי" a check, "לא הספקתי" a cross), beside the words that say it. */
export function OutcomeIcon({ outcome, className = 'size-3' }: { outcome: CalendarEvent['outcome']; className?: string }) {
  return outcome ? <Icon name={outcome === 'done' ? 'check' : 'close'} className={`shrink-0 ${className}`} /> : null;
}
const OUTCOME_WORD = { done: 'למדתי', missed: 'לא הספקתי' } as const;
export const outcomeWord = (outcome: CalendarEvent['outcome']) => (outcome ? OUTCOME_WORD[outcome] : null);

/** The calendar's own surfaces: a tint of the accent, never plain white; the header is the accent itself. */
export const CAL_SURFACE = 'bg-[color:color-mix(in_srgb,var(--color-accent)_9%,white)]';
export const CAL_DIM = 'bg-[color:color-mix(in_srgb,var(--color-accent)_18%,white)]';
export const CAL_HEAD = 'bg-accent text-white';

/** Hands the course's color to EVENT_TONE's classes (the `--ev` variable). No course: the grey of a control's border. */
export const eventColor = (color: string | null) => ({ '--ev': color ?? 'var(--color-control-border)' }) as CSSProperties;

/** "הגשה" or "בוחן": the first part of a due marker's meta. */
export const dueWord = (e: CalendarEvent) => e.meta.split(' · ')[0];

/** The full spoken name of an event. */
export const eventLabel = (e: CalendarEvent) =>
  e.kind === 'due'
    ? `${e.title}, ${e.meta}, ${dayName(e.date)} ${shortDate(e.date)}${e.allDay ? '' : ` ${e.start}`}${e.done ? ', בוצע' : ''}`
    : `${e.title} ${spokenRange(e.start, e.end)}, ${KIND_LABEL[e.kind]}, ${dayName(e.date)} ${shortDate(e.date)}. ${e.meta}`;

/** The flag that marks a due date in the month view. */
export function FlagIcon({ className = 'size-3' }: { className?: string }) {
  return (
    <Icon name="flag" className={className} />
  );
}

const SWITCH =
  'pressable inline-flex min-h-11 items-center rounded-[10px] px-4 font-medium text-accent hover:bg-fill aria-[current=page]:bg-accent aria-[current=page]:text-on-accent';

/** "שבוע / חודש": two links, the open one marked as the current page. */
export function ViewSwitch({ view, weekHref, monthHref }: { view: 'week' | 'month'; weekHref: string; monthHref: string }) {
  return (
    <nav aria-label="תצוגת היומן" className="flex items-center gap-1 rounded-xl bg-[var(--glass-fill-strong)] p-1">
      <Link href={weekHref} aria-current={view === 'week' ? 'page' : undefined} className={SWITCH}>
        שבוע
      </Link>
      <Link href={monthHref} aria-current={view === 'month' ? 'page' : undefined} className={SWITCH}>
        חודש
      </Link>
    </nav>
  );
}

/** Which color is which course. From lg only: on a phone every row already names its course. */
export function Legend({ courses }: { courses: CourseLegend[] }) {
  if (courses.length === 0) return null;
  return (
    <ul aria-label="צבעי הקורסים" className="hidden flex-wrap gap-x-4 gap-y-1 text-sm lg:flex">
      {courses.map((c) => (
        <li key={c.id} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-[4px]" style={{ backgroundColor: c.color }} />
          <bdi>{c.name}</bdi>
        </li>
      ))}
    </ul>
  );
}

/**
 * "הוסרו מהיומן (N)": the class sessions the student removed, each with "החזר". Closed until
 * asked for, and absent when nothing was removed.
 */
export function HiddenSessions({ items }: { items: HiddenSession[] }) {
  const [pending, startTransition] = useTransition();
  if (items.length === 0) return null;
  const restore = (id: string) =>
    startTransition(async () => {
      const r = await restoreSession(id);
      toast(r.ok ? 'הוחזר ליומן' : 'לא הצלחנו להחזיר. נסה שוב.');
    });
  return (
    <details className="text-sm">
      <summary className="pressable inline-flex min-h-11 cursor-pointer items-center rounded-[10px] px-2 font-medium text-accent hover:bg-fill">
        הוסרו מהיומן (<span className="tabular-nums">{items.length}</span>)
      </summary>
      <ul aria-label="שיעורים שהוסרו מהיומן" className="flex flex-col gap-1 pt-1" aria-busy={pending}>
        {items.map((h) => (
          <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-[4px]" style={{ backgroundColor: h.color ?? 'var(--color-control-border)' }} />
            <bdi className="min-w-0 flex-1">{h.label}</bdi>
            <Button variant="ghost" disabled={pending} onClick={() => restore(h.id)}>
              החזר<span className="sr-only">: {h.label}</span>
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
