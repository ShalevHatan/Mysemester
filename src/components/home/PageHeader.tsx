import type { ReactNode } from 'react';
import { jerusalemDay } from '@/domain/jerusalem-day';

export type TermLike = { label: string; starts_on: string; ends_on: string };

/** The tasks card on the home page (page.tsx); its groups are `#tasks-<group>`. */
export const TASKS_ANCHOR = 'tasks';

/** The label of the term that contains today (in Jerusalem), or null between terms. */
export function currentTermLabel(terms: TermLike[], now: number): string | null {
  const today = jerusalemDay(new Date(now));
  return terms.find((t) => t.starts_on <= today && today <= t.ends_on)?.label ?? null;
}

/**
 * The semester and "השבוע שלי", with the planning link and the page's action on the inline end.
 */
export function PageHeader({
  termLabel,
  action = null,
}: {
  termLabel: string | null;
  /** The page's quick actions ("+ תרגול", "+ מטלה"), on the inline end. */
  action?: ReactNode;
}) {
  return (
    <header className="material-heavy flex flex-wrap items-end justify-between gap-x-6 gap-y-2 rounded-[22px] px-5 py-4 max-lg:px-4">
      <div className="flex flex-col gap-1">
        {termLabel ? (
          <p className="text-sm font-medium text-text-muted">
            <bdi>{termLabel}</bdi>
          </p>
        ) : null}
        <h1 className="text-page">השבוע שלי</h1>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <a href="/calendar" className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline underline-offset-4">
          לתכנון השבוע
        </a>
        {action}
      </div>
    </header>
  );
}
