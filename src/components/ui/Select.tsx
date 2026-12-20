import type { ComponentProps } from 'react';
import { timeOptions } from '@/domain/calendar';
import { FIELD } from './field';

/**
 * A list to choose from. It stays the browser's own <select> (keyboard, screen readers and the
 * phone's picker all keep working) and takes the look of the other fields; `.ui-select` in
 * globals.css draws the arrow and, where the browser allows it, the open list too.
 */
export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return <select className={`ui-select ${FIELD} pe-9 ${className}`.trim()} {...props} />;
}

export type TimeSelectProps = Omit<ComponentProps<'select'>, 'value' | 'children'> & {
  /** "HH:MM", or "" for none. */
  value: string;
  /** What the empty choice says: "ללא שעה" for an optional time. */
  emptyLabel?: string;
  /** Times off the quarter hour to offer as well, e.g. "23:59" for a hand-in. */
  extra?: readonly string[];
};

/** A time of day on a 24-hour clock, by quarter hours. The same on every device, with no AM or PM. */
export function TimeSelect({ value, emptyLabel = 'בחר שעה', extra, className = '', ...props }: TimeSelectProps) {
  return (
    <Select value={value} className={`tabular-nums ${className}`.trim()} {...props}>
      <option value="">{emptyLabel}</option>
      {timeOptions(value, extra).map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </Select>
  );
}
