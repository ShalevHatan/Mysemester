'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';

/** The section's heading: the banner under the page header moves focus here. */
export const PRE_CONNECTION_TITLE_ID = 'pre-connection-title';
/** The banner asks the list to open (it is collapsed by default) before moving focus to it. */
export const PRE_CONNECTION_OPEN_EVENT = 'pre-connection:open';

/** The line that says how many items were already past due when the student connected. */
export function preConnectionText(count: number): string {
  return count === 1
    ? 'לפני שחיברת: מטלה אחת שמועדה עבר. סמן מה כבר הגשת.'
    : `לפני שחיברת: ${count} מטלות שמועדן עבר. סמן מה כבר הגשת.`;
}

/**
 * Items whose due date passed before the student connected Moodle: never "באיחור", listed apart
 * and collapsed, since they are a one-time cleanup and not this week's work.
 */
export function PreConnectionList({ count, children }: { count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const listId = useId();

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(PRE_CONNECTION_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(PRE_CONNECTION_OPEN_EVENT, onOpen);
  }, []);

  return (
    <section aria-labelledby={PRE_CONNECTION_TITLE_ID} className="flex flex-col gap-1 border-t border-separator pt-4">
      <h3 id={PRE_CONNECTION_TITLE_ID} tabIndex={-1} className="scroll-mt-4 text-sm font-semibold">
        {preConnectionText(count)}
      </h3>
      <Button
        variant="ghost"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((v) => !v)}
        className="self-start px-2 text-sm"
      >
        {open ? 'הסתר את הרשימה' : `הצג (${count})`}
      </Button>
      {open ? (
        <ul id={listId} className="divide-y divide-separator">
          {children}
        </ul>
      ) : null}
    </section>
  );
}
