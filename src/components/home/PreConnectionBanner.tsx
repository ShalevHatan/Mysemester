'use client';

import { PRE_CONNECTION_OPEN_EVENT, PRE_CONNECTION_TITLE_ID, preConnectionText } from './PreConnectionList';

/** A note beside the tasks (under the week's plan) that opens the "לפני שחיברת" list: expands it, scrolls to it and moves focus there. */
export function PreConnectionBanner({ count }: { count: number }) {
  const open = () => {
    window.dispatchEvent(new Event(PRE_CONNECTION_OPEN_EVENT));
    // After the list renders open.
    requestAnimationFrame(() => {
      const heading = document.getElementById(PRE_CONNECTION_TITLE_ID);
      if (!heading) return;
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      heading.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
      heading.focus({ preventScroll: true });
    });
  };

  return (
    <p className="material-heavy flex flex-wrap items-center gap-x-3 rounded-[22px] px-4 py-1 text-sm">
      <span className="py-2">{preConnectionText(count)}</span>
      <button
        type="button"
        onClick={open}
        className="pressable inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4"
      >
        לרשימה
      </button>
    </p>
  );
}
