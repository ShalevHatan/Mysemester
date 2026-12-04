'use client';

import { useState, type MouseEvent } from 'react';

export type CheckboxProps = {
  checked: boolean;
  /** The accessible name, e.g. "סמן כהושלם: <title>". */
  label: string;
  /** Keep the label for screen readers only (the row shows the title next to the box). */
  hideLabel?: boolean;
  disabled?: boolean;
  /** `viaKeyboard` is true for Space/Enter (click with `detail === 0`): callers skip motion then. */
  onCheckedChange: (checked: boolean, viaKeyboard: boolean) => void;
  className?: string;
};

/** A 20px box inside a 44px hit area, exposed as role=checkbox with aria-checked. */
export function Checkbox({ checked, label, hideLabel = false, disabled = false, onCheckedChange, className = '' }: CheckboxProps) {
  const [instant, setInstant] = useState(false);

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    const viaKeyboard = event.detail === 0;
    setInstant(viaKeyboard);
    onCheckedChange(!checked, viaKeyboard);
  };

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      data-instant={instant ? '' : undefined}
      onClick={onClick}
      className={`pressable group inline-flex min-h-11 min-w-11 items-center gap-3 rounded-lg disabled:cursor-not-allowed disabled:opacity-60 ${hideLabel ? 'justify-center' : 'justify-start self-start px-2'} ${className}`}
    >
      <span
        aria-hidden="true"
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-md border-[1.5px] border-checkbox-border bg-white group-aria-checked:border-accent group-aria-checked:bg-accent"
      >
        <svg viewBox="0 0 20 20" className="ui-check size-4 text-on-accent" fill="none">
          <path d="M5 10.5l3.2 3.2L15 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      {hideLabel ? <span className="sr-only">{label}</span> : <span>{label}</span>}
    </button>
  );
}
