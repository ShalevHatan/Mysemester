'use client';

import Link from 'next/link';
import { useTransition, type CSSProperties } from 'react';
import { restoreSession } from '@/app/(app)/calendar/actions';
import { toast } from '@/components/ui/Toaster';
import type { CalendarEvent, HiddenSession } from '@/domain/calendar-view';

export type CourseLegend = { id: string; name: string; color: string };

export const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
export const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
export const MONTH_NAMES = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
export const KIND_LABEL: Record<CalendarEvent['kind'], string> = {
  session: 'שיעור',
  exam: 'מבחן',
  block: 'זמן תפוס',
  study: 'למידה',
  due: 'מועד',
};

export const shortDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${m}`;
};
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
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

/** The calendar's own surfaces: a tint of the accent, never plain white; the header is the accent itself. */
export const CAL_SURFACE = 'bg-[color:color-mix(in_srgb,var(--color-accent)_9%,white)]';
export const CAL_DIM = 'bg-[color:color-mix(in_srgb,var(--color-accent)_18%,white)]';
export const CAL_HEAD = 'bg-accent text-white';

export const eventColor = (color: string | null) => ({ '--ev': color ?? 'var(--color-control-border)' }) as CSSProperties;

/** "הגשה" or "בוחן": the first part of a due marker's meta. */
export const dueWord = (e: CalendarEvent) => e.meta.split(' · ')[0];

/** The full spoken name of an event. */
export const eventLabel = (e: CalendarEvent) =>
  e.kind === 'due'
    ? `${e.title}, ${e.meta}, ${dayName(e.date)} ${shortDate(e.date)}${e.allDay ? '' : ` ${e.start}`}${e.done ? ', בוצע' : ''}`
    : `${e.title} ${e.start}–${e.end}, ${KIND_LABEL[e.kind]}, ${dayName(e.date)} ${shortDate(e.date)}. ${e.meta}`;

export function FlagIcon({ className = 'size-3' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className={`shrink-0 ${className}`} fill="none">
      <path d="M4 14V2.5M4 3h7.5l-1.8 2.75L11.5 8.5H4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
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
            <button
              type="button"
              disabled={pending}
              onClick={() => restore(h.id)}
              className="pressable inline-flex min-h-11 items-center rounded-[10px] px-3 font-medium text-accent hover:bg-fill disabled:opacity-60"
            >
              החזר<span className="sr-only">: {h.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
