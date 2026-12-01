import { useId, type ReactNode } from 'react';

export function preConnectionText(count: number): string {
  return count === 1
    ? 'לפני שחיברת: מטלה אחת שמועדה עבר. סמן מה כבר הגשת.'
    : `לפני שחיברת: ${count} מטלות שמועדן עבר. סמן מה כבר הגשת.`;
}

/** Items whose due date passed before the student connected Moodle: never "באיחור", listed apart. */
export function PreConnectionList({ count, children }: { count: number; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1 border-t border-separator pt-4">
      <h3 id={id} className="text-sm font-semibold">
        {preConnectionText(count)}
      </h3>
      <ul className="divide-y divide-separator">{children}</ul>
    </section>
  );
}
