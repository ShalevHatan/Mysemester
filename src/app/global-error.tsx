'use client';

import { buttonClasses } from '@/components/ui/Button';
import './globals.css';

/**
 * Shown when the root layout itself fails, in place of the framework's raw screen (security audit,
 * Dec 2026). It replaces the layout, so it brings its own html and body, in Hebrew and right to left.
 * Nothing about the error is shown: the details stay in the server log.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="he" dir="rtl" className="h-full">
      <body className="min-h-full">
        <title>משהו השתבש</title>
        <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-sm flex-col gap-4 px-4 py-16">
          <h1 className="text-2xl font-semibold">משהו השתבש</h1>
          <p className="text-text-muted">האתר לא הצליח להיטען. אפשר לנסות שוב, ואם זה חוזר, לרענן את הדף בעוד כמה דקות.</p>
          <button
            type="button"
            onClick={() => retry()}
            className={buttonClasses('secondary', 'self-start')}
          >
            נסה שוב
          </button>
        </main>
      </body>
    </html>
  );
}
