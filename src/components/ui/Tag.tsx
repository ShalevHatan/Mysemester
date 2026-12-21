import type { ReactNode } from 'react';

export type TagTone = 'neutral' | 'danger' | 'warning' | 'accent';

// Opaque tints; text color alone never carries the status, the label always says it.
const TONES: Record<TagTone, string> = {
  neutral: 'bg-fill-strong text-foreground',
  danger: 'bg-danger-bg text-danger',
  warning: 'bg-warning-bg text-warning',
  accent: 'bg-accent-bg text-accent',
};

/** A small rounded label for a status or a kind. */
export function Tag({ tone = 'neutral', className = '', children }: { tone?: TagTone; className?: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium tabular-nums ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
