'use client';

import { PRE_CONNECTION_TITLE_ID, preConnectionText } from './PreConnectionList';

/** A note beside the tasks (under the exam card) that opens the "לפני שחיברת" list: scrolls to it and moves focus there. */
export function PreConnectionBanner({ count }: { count: number }) {
  const open = () => {
    const heading = document.getElementById(PRE_CONNECTION_TITLE_ID);
    if (!heading) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    heading.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    heading.focus({ preventScroll: true });
  };

  return (
    <p className="material flex flex-wrap items-center gap-x-3 px-4 py-1 text-sm">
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
