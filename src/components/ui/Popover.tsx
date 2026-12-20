'use client';

import { useEffect, useId, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import { buttonClasses, type ButtonVariant } from './Button';
import { FIELD } from './field';

const GAP = 6;
const EDGE = 8;
const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export type PopoverProps = {
  /** The trigger's content (its accessible name). */
  trigger: ReactNode;
  /** A button, or `field`: the look of a form field, for a trigger that shows a value (DateField). */
  triggerVariant?: ButtonVariant | 'field';
  triggerClassName?: string;
  /** More attributes for the trigger: an id for its <label>, a role, aria-invalid, aria-describedby. */
  triggerProps?: Pick<ComponentProps<'button'>, 'id' | 'role' | 'aria-invalid' | 'aria-describedby' | 'aria-busy'>;
  /** The trigger's accessible name when its content is not enough; it must start with the visible text. */
  triggerLabel?: string;
  /** The popover's accessible name. */
  label: string;
  /** Children, or a render function that receives `close` (e.g. after choosing an option). */
  children: ReactNode | ((close: () => void) => ReactNode);
  className?: string;
};

/**
 * A light-dismiss popover (HTML popover API) under its trigger, aligned to the inline start.
 * It grows from the press point (or the trigger's center for the keyboard, with no motion).
 * Esc or a click outside closes it, and focus returns to the trigger.
 */
export function Popover({
  trigger,
  triggerVariant = 'secondary',
  triggerClassName = '',
  triggerLabel,
  triggerProps,
  label,
  children,
  className = '',
}: PopoverProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpenOnPress = useRef(false);
  const [open, setOpen] = useState(false);

  // By id, not the ref: render-time children receive it (refs are not read during render).
  const close = () => document.getElementById(id)?.hidePopover();

  const place = (origin?: { x: number; y: number }) => {
    const button = triggerRef.current;
    const panel = panelRef.current;
    if (!button || !panel) return;
    const t = button.getBoundingClientRect();
    // offset sizes ignore the entry scale(0.95).
    const p = { width: panel.offsetWidth, height: panel.offsetHeight };
    const rtl = getComputedStyle(button).direction === 'rtl';
    // Inline-start alignment: the right edges line up in RTL.
    let left = rtl ? t.right - p.width : t.left;
    left = Math.min(Math.max(left, EDGE), window.innerWidth - p.width - EDGE);
    const below = t.bottom + GAP + p.height <= window.innerHeight - EDGE || t.top - GAP - p.height < EDGE;
    // A panel taller than the room on either side stays whole on screen, over its trigger if it must.
    const top = Math.max(Math.min(below ? t.bottom + GAP : t.top - GAP - p.height, window.innerHeight - p.height - EDGE), EDGE);
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    if (origin) {
      const x = Math.min(Math.max(origin.x - left, 0), p.width);
      panel.style.transformOrigin = `${x}px ${below ? 0 : p.height}px`;
    }
  };

  const onPointerDown = () => {
    // A press outside an open popover light-dismisses it before the click arrives.
    wasOpenOnPress.current = open;
  };

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    const panel = panelRef.current;
    if (!panel) return;
    const viaKeyboard = event.detail === 0;
    if (open || (!viaKeyboard && wasOpenOnPress.current)) {
      wasOpenOnPress.current = false;
      if (open) panel.hidePopover();
      return;
    }
    const t = event.currentTarget.getBoundingClientRect();
    const origin = viaKeyboard ? { x: t.left + t.width / 2, y: t.bottom } : { x: event.clientX, y: event.clientY };
    panel.toggleAttribute('data-instant', viaKeyboard);
    panel.showPopover();
    place(origin);
    // The panel may name where to start (the chosen day of a calendar); otherwise its first control.
    (panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel.querySelector<HTMLElement>(FOCUSABLE))?.focus();
  };

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const onToggle = (event: Event) => {
      const isOpen = (event as ToggleEvent).newState === 'open';
      setOpen(isOpen);
      if (isOpen) return;
      const active = document.activeElement;
      if (!active || active === document.body || panel.contains(active)) triggerRef.current?.focus();
    };
    panel.addEventListener('toggle', onToggle);
    return () => panel.removeEventListener('toggle', onToggle);
  }, []);

  useEffect(() => {
    if (!open) return;
    const reposition = () => place();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-label={triggerLabel}
        aria-expanded={open}
        aria-controls={id}
        onPointerDown={onPointerDown}
        onClick={onClick}
        className={
          triggerVariant === 'field'
            ? `${FIELD} inline-flex items-center gap-2 text-start disabled:cursor-not-allowed disabled:opacity-60 ${triggerClassName}`.trim()
            : buttonClasses(triggerVariant, triggerClassName)
        }
        {...triggerProps}
      >
        {trigger}
      </button>
      <div
        ref={panelRef}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        // Opaque: a popover floats over cards, and material never stacks on material.
        className={`ui-popover inset-auto m-0 max-h-[min(24rem,calc(100dvh-1rem))] min-w-48 max-w-[calc(100vw-1rem)] overflow-auto rounded-xl border border-separator bg-white p-2 text-foreground shadow-[0_2px_6px_rgba(16,40,48,0.08),0_12px_32px_rgba(16,40,48,0.14)] ${className}`}
      >
        {typeof children === 'function' ? children(close) : children}
      </div>
    </>
  );
}
