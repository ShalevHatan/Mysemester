'use client';

import { useEffect, useId, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { Button } from './Button';
import { Icon } from './Icon';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export type DialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** Opened from the keyboard: appear without motion. */
  instant?: boolean;
  children?: ReactNode;
};

/**
 * A modal <dialog>: centered from 768px, a bottom sheet below it. showModal() makes the page
 * inert; Tab also wraps inside. Esc, the scrim or "סגירה" close it, and focus returns to
 * whatever opened it.
 */
export function Dialog({ open, onOpenChange, title, description, instant = false, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const pressStartedOnScrim = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      // Start on the first field of the body; the close button only when the body has none.
      const body = bodyRef.current;
      if (body && !body.contains(document.activeElement)) body.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // The page behind a modal does not scroll.
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // Esc, the scrim and the close button all end in 'close'.
    const onClose = () => {
      onOpenChange(false);
      const target = returnTo.current;
      returnTo.current = null;
      if (target?.isConnected) target.focus();
    };
    dialog.addEventListener('close', onClose);
    return () => dialog.removeEventListener('close', onClose);
  }, [onOpenChange]);

  // The dialog box has no padding of its own, so the element itself is the scrim. A press must
  // start and end there: a drag from inside the dialog (e.g. selecting text) never closes it.
  const onPointerDown = (event: PointerEvent<HTMLDialogElement>) => {
    pressStartedOnScrim.current = event.target === event.currentTarget;
  };

  const onScrimClick = (event: MouseEvent<HTMLDialogElement>) => {
    const startedOnScrim = pressStartedOnScrim.current;
    pressStartedOnScrim.current = false;
    if (startedOnScrim && event.target === event.currentTarget) event.currentTarget.close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Tab') return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      data-instant={instant ? '' : undefined}
      onPointerDown={onPointerDown}
      onClick={onScrimClick}
      onKeyDown={onKeyDown}
      className="ui-dialog m-auto w-[calc(100%-2rem)] max-w-lg overflow-visible rounded-2xl bg-white p-0 text-foreground shadow-[0_24px_64px_rgba(16,40,48,0.24)] max-md:mb-0 max-md:w-full max-md:max-w-full max-md:rounded-b-none"
    >
      <div className="flex max-h-[85dvh] flex-col gap-4 overflow-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id={titleId} className="text-card">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="text-sm text-text-muted">
                {description}
              </p>
            ) : null}
          </div>
          <Button variant="ghost" aria-label="סגירה" title="סגירה" className="-me-2 -mt-2 w-11 px-0" onClick={() => ref.current?.close()}>
            <Icon name="close" className="size-5" />
          </Button>
        </div>
        <div ref={bodyRef} className="flex flex-col gap-4">
          {children}
        </div>
      </div>
    </dialog>
  );
}
