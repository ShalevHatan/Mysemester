"use client";

import { buttonClasses } from "@/components/ui/Button";

export default function ErrorPage({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-sm flex-col gap-4 px-4 py-16">
      <h1 className="text-2xl font-semibold">משהו השתבש</h1>
      <p className="text-text-muted">הפעולה לא הושלמה. אפשר לנסות שוב, ואם זה חוזר — לרענן את הדף.</p>
      <button
        type="button"
        onClick={() => retry()}
        className={buttonClasses('secondary', 'self-start')}
      >
        נסה שוב
      </button>
    </main>
  );
}
