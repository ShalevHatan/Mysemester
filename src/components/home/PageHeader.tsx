import type { ReactNode } from 'react';
import { jerusalemDay } from '@/domain/jerusalem-day';

export type TermLike = { label: string; starts_on: string; ends_on: string };

/** Open items in each of the tasks card's groups. */
export type WeekCounts = { overdue: number; today: number; week: number };

/** The tasks card on the home page (page.tsx). Each count links to its group, `#tasks-<group>`. */
export const TASKS_ANCHOR = 'tasks';

const GROUPS = [
  { key: 'overdue', label: 'באיחור' },
  { key: 'today', label: 'היום' },
  { key: 'week', label: 'השבוע' },
] as const;

/** The label of the term that contains today (in Jerusalem), or null between terms. */
export function currentTermLabel(terms: TermLike[], now: number): string | null {
  const today = jerusalemDay(new Date(now));
  return terms.find((t) => t.starts_on <= today && today <= t.ends_on)?.label ?? null;
}

/** "2 באיחור · 1 היום · 3 השבוע": the non-empty groups, each a link to the tasks card. */
function WeekSummary({ counts }: { counts: WeekCounts }) {
  const shown = GROUPS.filter((g) => counts[g.key] > 0);
  if (shown.length === 0) return <p className="text-card text-text-muted">אין מטלות פתוחות השבוע</p>;
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-card tabular-nums">
      {shown.map((g, i) => (
        <span key={g.key} className="inline-flex items-center gap-x-2">
          {i > 0 ? (
            <span aria-hidden="true" className="text-text-muted">
              ·
            </span>
          ) : null}
          <a
            href={`#${TASKS_ANCHOR}-${g.key}`}
            className={`inline-flex min-h-11 items-center underline decoration-separator decoration-2 underline-offset-[6px] hover:decoration-current${
              g.key === 'overdue' ? ' text-danger' : ''
            }`}
          >
            {counts[g.key]} {g.label}
          </a>
        </span>
      ))}
    </p>
  );
}

/**
 * The semester, "הקורסים שלי", and this week in one line (omitted while loading), with the
 * (not yet available) planning link on the inline end.
 */
export function PageHeader({
  termLabel,
  counts = null,
  action = null,
}: {
  termLabel: string | null;
  counts?: WeekCounts | null;
  /** The page's primary action ("+ פריט חדש"), on the inline end. */
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="flex flex-col gap-1">
        {termLabel ? (
          <p className="text-sm font-medium text-text-muted">
            <bdi>{termLabel}</bdi>
          </p>
        ) : null}
        <h1 className="text-page">הקורסים שלי</h1>
        {counts ? <WeekSummary counts={counts} /> : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {/* Weekly planning arrives in a later stage: a link that says so and goes nowhere. */}
        <a role="link" aria-disabled="true" className="py-2 text-sm font-medium text-text-muted">
          לתכנון השבוע (בקרוב)
        </a>
        {action}
      </div>
    </header>
  );
}
