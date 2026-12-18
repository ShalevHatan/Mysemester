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
  grid: { hourPx: number; first: number; last: number },
  onDrop: (e: CalendarEvent, to: SlotTarget) => void,
): {
  /** The drag in progress: the event and where it would land. */
  drag: ({ id: string } & SlotTarget) | null;
  /** Pointer handlers for a draggable event's button. */
  bind: (e: CalendarEvent) => Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>;
  /** True for the click that ends a drag (also a cancelled one), which must not open the dialog. */
  wasDrag: () => boolean;
} {
  const [drag, setDrag] = useState<({ id: string } & SlotTarget) | null>(null);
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

  const bind = (e: CalendarEvent) => ({
    onPointerDown: (ev: PointerEvent<HTMLButtonElement>) => {
      if (ev.pointerType !== 'mouse' || ev.button !== 0) return;
      // The button keeps getting the pointer's moves, also outside itself.
      ev.currentTarget.setPointerCapture(ev.pointerId);
      press.current = { e, x: ev.clientX, y: ev.clientY, target: { day: e.date, start: toMinutes(e.start) }, moved: false, cancelled: false };
    },
    onPointerMove: (ev: PointerEvent<HTMLButtonElement>) => {
      const p = press.current;
      if (!p || p.cancelled) return;
      if (!p.moved && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < THRESHOLD_PX) return;
      p.moved = true;
      const start = toMinutes(p.e.start);
      const target = {
        day: dayAt(ev.clientX) ?? p.target.day,
        start: draggedStart(start, toMinutes(p.e.end) - start, ((ev.clientY - p.y) / grid.hourPx) * 60, grid.first, grid.last),
      };
      p.target = target;
      setDrag((d) => (d && d.day === target.day && d.start === target.start ? d : { id: p.e.id, ...target }));
    },
    onPointerUp: () => {
      const p = press.current;
      press.current = null;
      if (!p?.moved) return;
      // The click this release ends with belongs to the drag; a later one (the keyboard's too) does not.
      clickIsDrag.current = true;
      setTimeout(() => {
        clickIsDrag.current = false;
      }, 0);
      setDrag(null);
      if (!p.cancelled && (p.target.day !== p.e.date || p.target.start !== toMinutes(p.e.start))) onDrop(p.e, p.target);
    },
    onPointerCancel: () => {
      press.current = null;
      setDrag(null);
    },
  });

  return { drag, bind, wasDrag: () => clickIsDrag.current };
}
