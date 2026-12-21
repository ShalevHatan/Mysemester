'use client';

/** The chip's look: chosen, empty (nothing to show), or plain. */
function chipClasses(on: boolean, empty: boolean) {
  const base = 'pressable inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm';
  if (on) return `${base} border-accent bg-accent-bg font-semibold text-accent`;
  // Nothing to show: still read out with its count, but quiet and inert.
  if (empty) return `${base} cursor-not-allowed border-separator bg-transparent text-text-muted`;
  return `${base} on-light border-checkbox-border bg-white`;
}

/** A filter with its count ("דורש תשומת לב 2"), pressed or not. Empty and off, it is inert. */
export function FilterChip({
  label,
  count,
  on,
  onPress,
}: {
  label: string;
  count: number;
  on: boolean;
  onPress: () => void;
}) {
  // The chip that is on stays pressable even at 0, so it can always be turned off.
  const inert = count === 0 && !on;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-disabled={inert || undefined}
      onClick={inert ? undefined : onPress}
      className={chipClasses(on, inert)}
    >
      {label} <span className="tabular-nums">{count}</span>
    </button>
  );
}
