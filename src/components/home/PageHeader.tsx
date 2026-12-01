import { jerusalemDay } from '@/domain/jerusalem-day';

export type TermLike = { label: string; starts_on: string; ends_on: string };

/** The label of the term that contains today (in Jerusalem), or null between terms. */
export function currentTermLabel(terms: TermLike[], now: number): string | null {
  const today = jerusalemDay(new Date(now));
  return terms.find((t) => t.starts_on <= today && today <= t.ends_on)?.label ?? null;
}

/** "הקורסים שלי", the current semester above it, and the (not yet available) planning link. */
export function PageHeader({ termLabel }: { termLabel: string | null }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="flex flex-col gap-1">
        {termLabel ? (
          <p className="text-sm font-medium text-text-muted">
            <bdi>{termLabel}</bdi>
          </p>
        ) : null}
        <h1 className="text-page">הקורסים שלי</h1>
      </div>
      {/* Weekly planning arrives in a later stage: a link that says so and goes nowhere. */}
      <a role="link" aria-disabled="true" className="py-2 text-sm font-medium text-text-muted">
        לתכנון השבוע (בקרוב)
      </a>
    </header>
  );
}
