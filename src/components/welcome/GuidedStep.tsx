'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { buttonClasses } from '@/components/ui/Button';

/**
 * Where the student is in one step of the guide, from what they did:
 * 1 open the outside page, 2 do the lines there, 3 paste the link, 4 send it.
 */
type Stage = 1 | 2 | 3 | 4;

/**
 * One step's three lines, the button that opens the outside page and the connect form, with an
 * arrow on the line to do now and a ring on its control. Clicking the button moves to line 2,
 * coming back to this tab to line 3, and typing in the field to the send button. Pasting first
 * skips ahead: nothing here is required. The form itself (`children`) is not changed.
 */
export function GuidedStep({ lines, href, openLabel, children }: { lines: readonly string[]; href: string; openLabel: string; children: ReactNode }) {
  const [stage, setStage] = useState<Stage>(1);

  // Line 2 is done in the tab that opened: coming back to this one means it is time to paste.
  useEffect(() => {
    if (stage !== 2) return;
    const back = () => {
      if (document.visibilityState === 'visible') setStage(3);
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [stage]);

  const onInput = (e: FormEvent) => {
    if (e.target instanceof HTMLInputElement && e.target.name === 'url') setStage(e.target.value.trim() ? 4 : 3);
  };

  return (
    // React empties the form after every send, a refused link too: back to the paste line.
    <div data-stage={stage} className="guide flex flex-col gap-5" onInput={onInput} onReset={() => setStage(3)}>
      <ol className="flex list-decimal flex-col gap-1 ps-6 font-semibold">
        {lines.map((line, i) => {
          const n = i + 1;
          const now = n === stage;
          const done = n < stage;
          return (
            <li
              key={line}
              aria-current={now ? 'step' : undefined}
              className={`rounded-lg px-2 py-1.5 transition-colors ${now ? 'bg-accent-bg text-foreground' : done ? 'text-text-muted' : ''}`}
            >
              {now ? (
                <span aria-hidden="true" className="guide-arrow me-2 inline-block font-bold text-accent">
                  ←
                </span>
              ) : null}
              {line}
              {done ? (
                <>
                  <span aria-hidden="true" className="ms-2 text-accent">
                    ✓
                  </span>
                  <span className="sr-only"> (בוצע)</span>
                </>
              ) : null}
            </li>
          );
        })}
      </ol>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-guide="open"
        onClick={() => setStage((s) => (s < 2 ? 2 : s))}
        className={buttonClasses('secondary', 'self-start px-5')}
      >
        {openLabel}
        <span className="sr-only"> (בחלון חדש)</span>
      </a>
      {children}
    </div>
  );
}
