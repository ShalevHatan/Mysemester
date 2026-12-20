'use client';

import { useEffect, useRef, useState, type ButtonHTMLAttributes, type PointerEvent } from 'react';
import { draggedStart, toMinutes } from '@/domain/calendar';
import type { CalendarEvent } from '@/domain/calendar-view';

/** Where a dragged slot would land: its day, and its start in minutes from midnight. */
export type SlotTarget = { day: string; start: number };

/** A press becomes a drag once the pointer is this far from where it went down; less is a click. */
const THRESHOLD_PX = 5;

type Press = { e: CalendarEvent; x: number; y: number; target: SlotTarget; moved: boolean; cancelled: boolean };

/** The day column of the week grid (`data-col`) at this x, whatever the y. */
function dayAt(x: number): string | undefined {
  for (const col of document.querySelectorAll<HTMLElement>('[data-col]')) {
    const r = col.getBoundingClientRect();
    if (x >= r.left && x < r.right) return col.dataset.col;
  }
  return undefined;
}

/**
 * Dragging an event of the week grid with the mouse: up and down for the hour, sideways for the
 * day. It saves nothing: `onDrop` gets the event and where it was released, when that is not where
 * it was. Touch and the keyboard never drag; they open the event as before.
 */
export function useSlotDrag(
  /** `first` and `last` are the grid's hours in minutes from midnight; `last` may be earlier for some events. */
  grid: { hourPx: number; first: number; last: (e: CalendarEvent) => number },
  onDrop: (e: CalendarEvent, to: SlotTarget) => void,
): {
  /** The drag in progress: the event and where it would land. */
  drag: ({ e: CalendarEvent } & SlotTarget) | null;
  /** Pointer handlers for a draggable event's button. */
  bind: (
    e: CalendarEvent,
  ) => Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel' | 'onLostPointerCapture'>;
  /** True for the pointer's click that ends a drag (also a cancelled one), which must not open the dialog. */
  wasDrag: (click: { detail: number }) => boolean;
} {
  const [drag, setDrag] = useState<({ e: CalendarEvent } & SlotTarget) | null>(null);
  const press = useRef<Press | null>(null);
  const clickIsDrag = useRef(false);

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    // Esc: the rest of this press does nothing.
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (press.current) press.current.cancelled = true;
      setDrag(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dragging]);

  /** The press is over with nothing to save: the browser took the pointer away, or the release went elsewhere. */
  const drop = () => {
    press.current = null;
    setDrag(null);
  };

  const bind = (e: CalendarEvent) => ({
    onPointerDown: (ev: PointerEvent<HTMLButtonElement>) => {
      if (ev.pointerType !== 'mouse' || ev.button !== 0) return;
      // The button keeps getting the pointer's moves, also outside itself.
      ev.currentTarget.setPointerCapture(ev.pointerId);
      // Page coordinates: the page may scroll under a pointer that stays where it is.
      press.current = { e, x: ev.pageX, y: ev.pageY, target: { day: e.date, start: toMinutes(e.start) }, moved: false, cancelled: false };
    },
    onPointerMove: (ev: PointerEvent<HTMLButtonElement>) => {
      const p = press.current;
      if (!p) return;
      // No button held: the release of that press never got here (a menu took it), so this is not its drag.
      if (!(ev.buttons & 1)) return drop();
      if (p.cancelled) return;
      if (!p.moved && Math.hypot(ev.pageX - p.x, ev.pageY - p.y) < THRESHOLD_PX) return;
      p.moved = true;
      const start = toMinutes(p.e.start);
      const target = {
        day: dayAt(ev.clientX) ?? p.target.day,
        start: draggedStart(start, toMinutes(p.e.end) - start, ((ev.pageY - p.y) / grid.hourPx) * 60, grid.first, grid.last(p.e)),
      };
      p.target = target;
      setDrag((d) => (d && d.day === target.day && d.start === target.start ? d : { e: p.e, ...target }));
    },
    onPointerUp: (ev: PointerEvent<HTMLButtonElement>) => {
      const p = press.current;
      // A release that lands on a button which does not hold the pointer ends some other press: nothing is saved.
      const held = ev.currentTarget.hasPointerCapture(ev.pointerId);
      drop();
      if (!p?.moved) return;
      // The click this release ends with belongs to the drag; a later one (the keyboard's too) does not.
      clickIsDrag.current = true;
      setTimeout(() => {
        clickIsDrag.current = false;
      }, 0);
      if (held && !p.cancelled && (p.target.day !== p.e.date || p.target.start !== toMinutes(p.e.start))) onDrop(p.e, p.target);
    },
    onPointerCancel: drop,
    // After a release this changes nothing; in the middle of a drag, the browser took the pointer away.
    onLostPointerCapture: drop,
  });

  const wasDrag = (click: { detail: number }) => {
    // The keyboard's click (detail 0) is never the drag's, however soon after the release it comes.
    if (click.detail === 0 || !clickIsDrag.current) return false;
    // The drag has one click; the timer above is for a release whose click never got here.
    clickIsDrag.current = false;
    return true;
  };

  return { drag, bind, wasDrag };
}
