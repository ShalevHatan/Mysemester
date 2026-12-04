'use client';

import { useRef, useState, useTransition, type KeyboardEvent } from 'react';
import { setCanvasTheme } from '@/app/(app)/settings/appearance/actions';
import { toast } from '@/components/ui/Toaster';
import { CANVAS_THEME_LABEL, CANVAS_THEMES, DEFAULT_CANVAS_THEME, type CanvasTheme } from '@/domain/canvas-theme';

/** The root element carries the theme; the default theme carries no attribute. */
function paint(theme: CanvasTheme) {
  const root = document.documentElement;
  if (theme === DEFAULT_CANVAS_THEME) delete root.dataset.canvas;
  else root.dataset.canvas = theme;
}

/** The canvas colors as a radio group: each option is a swatch of the canvas itself, with its name. */
export function CanvasPicker({ current, labelledBy }: { current: CanvasTheme; labelledBy: string }) {
  const [chosen, setChosen] = useState(current);
  const [pending, start] = useTransition();
  const radios = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (theme: CanvasTheme) => {
    if (theme === chosen) return;
    const before = chosen;
    // The page changes at once; the cookie follows.
    setChosen(theme);
    paint(theme);
    start(async () => {
      const result = await setCanvasTheme(theme).catch(() => ({ ok: false }));
      if (result.ok) return;
      setChosen(before);
      paint(before);
      toast.error('לא הצלחנו לשמור. נסה שוב.');
    });
  };

  // A radio group: the arrows move the choice and the focus together (RTL: right is back).
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = { ArrowLeft: 1, ArrowDown: 1, ArrowRight: -1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = (index + step + CANVAS_THEMES.length) % CANVAS_THEMES.length;
    radios.current[next]?.focus();
    choose(CANVAS_THEMES[next]);
  };

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} aria-busy={pending} className="grid grid-cols-3 gap-3">
      {CANVAS_THEMES.map((theme, index) => {
        const on = theme === chosen;
        return (
          <button
            key={theme}
            ref={(el) => {
              radios.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => choose(theme)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className="pressable group flex min-h-11 flex-col gap-2 rounded-xl p-1.5 text-sm font-medium"
          >
            <span
              aria-hidden="true"
              data-canvas-swatch={theme}
              className="canvas-swatch flex h-16 w-full items-center justify-center rounded-lg border border-separator group-aria-checked:outline-2 group-aria-checked:outline-offset-2 group-aria-checked:outline-foreground"
            >
              <svg viewBox="0 0 20 20" className="ui-check size-6" fill="none">
                <path d="M5 10.5l3.2 3.2L15 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="text-center">{CANVAS_THEME_LABEL[theme]}</span>
          </button>
        );
      })}
    </div>
  );
}
