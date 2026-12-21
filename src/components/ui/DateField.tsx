'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { DAY_LETTERS, DAY_NAMES, MONTH_NAMES, addDays, formatDay, monthDays, shiftMonth } from '@/domain/calendar';
import { jerusalemDay, weekStart } from '@/domain/jerusalem-day';
import { Button, buttonClasses } from './Button';
import { Icon } from './Icon';
import { Popover, type PopoverProps } from './Popover';

// The page is right to left, so the left arrow goes forward in time.
const KEYS: Record<string, (day: string) => string> = {
  ArrowLeft: (d) => addDays(d, 1),
  ArrowRight: (d) => addDays(d, -1),
  ArrowUp: (d) => addDays(d, -7),
  ArrowDown: (d) => addDays(d, 7),
  Home: (d) => weekStart(d),
  End: (d) => addDays(weekStart(d), 6),
  PageUp: (d) => shiftMonth(d, -1),
  PageDown: (d) => shiftMonth(d, 1),
};

const MONTH_STEP = buttonClasses('ghost', 'w-11 px-0 text-foreground');
/** For useSyncExternalStore: a value that never changes has nothing to subscribe to. */
const noSubscribe = () => () => {};

/** One month, Sunday first. Arrows move by day and week, PageUp and PageDown by month. */
function MonthGrid({ value, clearable, onPick }: { value: string; clearable: boolean; onPick: (day: string) => void }) {
  // Today is known only in the browser: nothing is drawn on the server, so the two never disagree.
  const today = useSyncExternalStore(
    noSubscribe,
    () => jerusalemDay(new Date()),
    () => null,
  );
  // The day the keyboard is on; its month is the month shown.
  const [cursor, setCursor] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const byKey = useRef(false);

  useEffect(() => {
    if (!byKey.current) return;
    byKey.current = false;
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [cursor]);

  if (!today) return null;
  const active = cursor ?? (value || today);
  const month = active.slice(0, 7);
  const [y, m] = month.split('-').map(Number);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = KEYS[event.key];
    if (!move) return;
    event.preventDefault();
    byKey.current = true;
    setCursor(move(active));
  };

  return (
    <div className="flex w-[min(19.25rem,calc(100vw-2.75rem))] flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="החודש הקודם" title="החודש הקודם" onClick={() => setCursor(shiftMonth(active, -1))} className={MONTH_STEP}>
          <Icon name="chevronRight" className="size-5" />
        </button>
        <p aria-live="polite" className="font-semibold tabular-nums">
          {MONTH_NAMES[m - 1]} {y}
        </p>
        <button type="button" aria-label="החודש הבא" title="החודש הבא" onClick={() => setCursor(shiftMonth(active, 1))} className={MONTH_STEP}>
          <Icon name="chevronLeft" className="size-5" />
        </button>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 text-center text-sm font-medium text-text-muted">
        {DAY_LETTERS.map((letter) => (
          <span key={letter}>{letter}</span>
        ))}
      </div>
      <div ref={grid} role="group" aria-label="בחר יום" onKeyDown={onKeyDown} className="grid grid-cols-7">
        {monthDays(month).map((d, i) => (
          <button
            key={d}
            type="button"
            tabIndex={d === active ? 0 : -1}
            data-autofocus={d === active ? '' : undefined}
            aria-pressed={d === value}
            aria-current={d === today ? 'date' : undefined}
            aria-label={`${DAY_NAMES[i % 7]} ${formatDay(d)}`}
            onClick={() => onPick(d)}
            className={`pressable flex aspect-square items-center justify-center rounded-[10px] text-sm tabular-nums hover:bg-fill aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-on-accent aria-[current=date]:ring-2 aria-[current=date]:ring-inset aria-[current=date]:ring-accent ${d.startsWith(month) ? '' : 'text-text-muted'}`}
          >
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-separator pt-2">
        <Button variant="ghost" onClick={() => onPick(today)}>
          היום
        </Button>
        {clearable && value ? (
          <Button variant="ghost" onClick={() => onPick('')}>
            נקה
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export type DateFieldProps = NonNullable<PopoverProps['triggerProps']> & {
  /** "YYYY-MM-DD", or "" for none. */
  value: string;
  onChange: (day: string) => void;
  /** Offers "נקה", for a date that may stay empty. */
  clearable?: boolean;
  className?: string;
};

/**
 * A date, written the Israeli way (day.month.year) on every device, chosen from a Hebrew month
 * that starts on Sunday. The field names itself by its <label> (pass the label's `id`) and reads
 * its date as its value.
 */
export function DateField({ value, onChange, clearable = false, className = '', ...triggerProps }: DateFieldProps) {
  return (
    <Popover
      triggerVariant="field"
      triggerClassName={`tabular-nums ${className}`.trim()}
      triggerProps={{ role: 'combobox', ...triggerProps }}
      label="בחירת תאריך"
      // A whole month is taller than a menu: as tall as the screen allows, and only then scrolling.
      className="max-h-[calc(100dvh-1rem)]!"
      trigger={
        <>
          <span className={value ? 'whitespace-nowrap' : 'whitespace-nowrap text-text-muted'}>{value ? formatDay(value) : 'בחר תאריך'}</span>
          <Icon name="calendar" className="ms-auto size-4 text-text-muted" />
        </>
      }
    >
      {(close) => (
        <MonthGrid
          key={value}
          value={value}
          clearable={clearable}
          onPick={(day) => {
            close();
            onChange(day);
          }}
        />
      )}
    </Popover>
  );
}
