import type { ReactNode } from 'react';

/** The section's heading: the banner under the page header moves focus here. */
export const PRE_CONNECTION_TITLE_ID = 'pre-connection-title';

export function preConnectionText(count: number): string {
  return count === 1
    ? 'לפני שחיברת: מטלה אחת שמועדה עבר. סמן מה כבר הגשת.'
    : `לפני שחיברת: ${count} מטלות שמועדן עבר. סמן מה כבר הגשת.`;
}

/** Items whose due date passed before the student connected Moodle: never "באיחור", listed apart. */
export function PreConnectionList({ count, children }: { count: number; children: ReactNode }) {
  return (
    <section aria-labelledby={PRE_CONNECTION_TITLE_ID} className="flex flex-col gap-1 border-t border-separator pt-4">
      <h3 id={PRE_CONNECTION_TITLE_ID} tabIndex={-1} className="scroll-mt-4 text-sm font-semibold">
        {preConnectionText(count)}
      </h3>
      <ul className="divide-y divide-separator">{children}</ul>
    </section>
  );
}
