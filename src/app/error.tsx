"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-sm flex-col gap-4 px-4 py-16">
      <h1 className="text-2xl font-semibold">משהו השתבש</h1>
      <p className="text-text-muted">הפעולה לא הושלמה. אפשר לנסות שוב, ואם זה חוזר — לרענן את הדף.</p>
      <button
        type="button"
        onClick={() => reset()}
        className="pressable min-h-11 self-start rounded-md border border-neutral-900 px-4 font-medium"
      >
        נסה שוב
      </button>
    </main>
  );
}
