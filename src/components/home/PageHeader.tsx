import type { ReactNode } from 'react';

export { currentTermLabel, type TermLike } from '@/domain/term';

/** The tasks card on the home page (page.tsx); its groups are `#tasks-<group>`. */
export const TASKS_ANCHOR = 'tasks';

/** "השבוע שלי", with the planning link and the page's action on the inline end. The semester is in the top bar. */
export function PageHeader({
  action = null,
}: {
  /** The page's quick actions ("+ תרגול", "+ מטלה"), on the inline end. */
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <h1 className="text-page">השבוע שלי</h1>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <a href="/calendar" className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline underline-offset-4">
          לתכנון השבוע
        </a>
        {action}
      </div>
    </header>
  );
}
