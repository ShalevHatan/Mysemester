'use client';

import { useEffect, useState } from 'react';

/**
 * A whole number that counts up to its value on first paint (600ms, ease-out). The server renders
 * the final value, so without scripts, with reduced motion, or for a screen reader it is just the number.
 */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (value <= 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    let start: number | null = null;
    const step = (t: number) => {
      start ??= t;
      const p = Math.min((t - start) / 600, 1);
      setShown(Math.round(value * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <>
      <span aria-hidden="true">{shown.toLocaleString('he-IL')}</span>
      <span className="sr-only">{value.toLocaleString('he-IL')}</span>
    </>
  );
}
