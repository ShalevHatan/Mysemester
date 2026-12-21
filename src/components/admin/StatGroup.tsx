import type { ReactNode } from 'react';
import { CountUp } from './CountUp';
import { Icon, type IconName } from '@/components/ui/Icon';

/** One figure of the admin page. */
export type Stat = {
  label: string;
  /** A count (animated) or a ready-made text such as "3 / 3" or "לפני 4 דק׳". */
  value: number | string;
  /** Where the number comes from: table and window, shown small under it. */
  source?: string;
  tone?: 'good' | 'bad';
  note?: ReactNode;
};

const toneClass = { good: 'text-accent', bad: 'text-danger' } as const;

/** One glass card: a titled group of up to four numbers. */
export function StatGroup({ id, title, icon, stats, accent = 'users' }: { id: string; title: string; icon: IconName; stats: Stat[]; accent?: 'users' | 'demo' }) {
  const headingId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className="material scroll-mt-24 p-5 md:p-6">
      <h2 id={headingId} className="mb-4 flex items-center gap-2.5 text-card">
        <span
          className={`flex size-8 items-center justify-center rounded-full ${accent === 'demo' ? 'bg-[var(--adm-demo)]/15 text-[var(--adm-demo)]' : 'bg-accent-bg text-accent'}`}
        >
          <Icon name={icon} />
        </span>
        {title}
      </h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col">
            <dt className="text-sm text-text-muted">{s.label}</dt>
            <dd className={`text-3xl font-semibold tabular-nums ${s.tone ? toneClass[s.tone] : ''}`}>
              {typeof s.value === 'number' ? <CountUp value={s.value} /> : s.value}
            </dd>
            {s.note ? <dd className="text-xs text-text-muted">{s.note}</dd> : null}
            {s.source ? (
              <dd className="font-mono text-[11px] text-text-muted">
                <bdi>{s.source}</bdi>
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </section>
  );
}
