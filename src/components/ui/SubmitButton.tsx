'use client';

import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { buttonClasses } from './Button';
import { Icon } from './Icon';

/**
 * The main button of a form that leaves the page (sign-in, the demo). While the form is pending
 * the arrow gives way to a spinner in the same box, so the button never changes size, and a
 * second press does nothing.
 */
export function SubmitButton({ children, pendingLabel, className = '' }: { children: ReactNode; pendingLabel: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onClick={pending ? (e) => e.preventDefault() : undefined}
      className={buttonClasses('primary', `lift ${className}`)}
    >
      {children}
      <span aria-hidden="true" className="relative inline-flex size-4 items-center justify-center">
        <Icon name="arrowLeft" className="ui-arrow nudge size-4" />
        <span className="ui-spinner absolute inset-0" />
      </span>
      {pending ? (
        <span role="status" className="sr-only">
          {pendingLabel}
        </span>
      ) : null}
    </button>
  );
}
