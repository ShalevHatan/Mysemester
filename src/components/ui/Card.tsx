import { useId, type ReactNode } from 'react';

export type CardProps = {
  title: ReactNode;
  /** An optional control on the header's inline end (e.g. "+ פריט חדש"). */
  action?: ReactNode;
  /** Defaults to a generated id; pass one to move focus to the heading. */
  headingId?: string;
  headingLevel?: 2 | 3;
  className?: string;
  children?: ReactNode;
};

/** A material card: a <section> labelled by its heading. Content inside uses opaque fills or separators. */
export function Card({ title, action, headingId, headingLevel = 2, className = '', children }: CardProps) {
  const generated = useId();
  const id = headingId ?? generated;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <section aria-labelledby={id} className={`material flex flex-col gap-4 p-5 md:p-6 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading id={id} tabIndex={-1} className="text-card">
          {title}
        </Heading>
        {action ? <div className="ms-auto">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}
