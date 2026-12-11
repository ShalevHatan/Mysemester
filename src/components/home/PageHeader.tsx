import type { ReactNode } from 'react';
import { Logo } from '@/components/shell/Logo';

export { currentTermLabel, type TermLike } from '@/domain/term';

/** The tasks card on the home page (page.tsx); its groups are `#tasks-<group>`. */
export const TASKS_ANCHOR = 'tasks';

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
    // Title, logo in the middle, actions: three columns from md up; on phones the logo leads, centered.
    <header className="material-heavy grid grid-cols-1 items-center gap-x-6 gap-y-3 rounded-[22px] px-5 py-4 max-lg:px-4 md:grid-cols-[1fr_auto_1fr]">
      <div className="flex flex-col gap-1">
        {termLabel ? (
          <p className="text-sm font-medium text-text-muted">
            <bdi>{termLabel}</bdi>
          </p>
        ) : null}
        <h1 className="text-page">השבוע שלי</h1>
      </div>
      <Logo className="order-first size-16 justify-self-center md:order-none md:size-20" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:justify-self-end">
        <a href="/calendar" className="inline-flex min-h-11 items-center text-sm font-medium text-accent underline underline-offset-4">
          לתכנון השבוע
        </a>
        {action}
      </div>
    </header>
  );
}
