import { spokenRange } from '@/domain/calendar';

/**
 * A time range, the same on every screen: read left to right ("08:30–10:30") even inside
 * right-to-left text, and in words for a screen reader ("מ־08:30 עד 10:30"). A range with no
 * length (an exam with only a start) is its one time.
 */
export function TimeRange({ start, end, className = '' }: { start: string; end: string; className?: string }) {
  if (start === end) return <span className={`tabular-nums ${className}`.trim()}>{start}</span>;
  return (
    <span className={`tabular-nums ${className}`.trim()}>
      <span dir="ltr" aria-hidden="true">
        {start}–{end}
      </span>
      <span className="sr-only">{spokenRange(start, end)}</span>
    </span>
  );
}
