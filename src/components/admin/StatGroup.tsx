import type { ReactNode } from 'react';
import { CountUp } from './CountUp';
import { Icon, type IconName } from './icons';

export type Stat = {
  label: string;
  /** A count (animated) or a ready-made text such as "3 / 3" or "לפני 4 דק׳". */
  value: number | string;
  /** Where the number comes from: table and window, shown small under it. */
  source?: string;
  tone?: 'good' | 'bad';
  note?: ReactNode;
};

const toneClass = { good: 'text-[var(--adm-green-text)]', bad: 'text-[var(--adm-danger)]' } as const;

/** One glass card: a titled group of up to four numbers. */
export function StatGroup({ id, title, icon, stats, accent = 'users' }: { id: string; title: string; icon: IconName; stats: Stat[]; accent?: 'users' | 'demo' }) {
  const headingId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className="adm-glass scroll-mt-24 p-5">
      <h2 id={headingId} className="mb-4 flex items-center gap-2.5 text-base font-medium">
        <span
          className={`flex size-8 items-center justify-center rounded-full ${accent === 'demo' ? 'bg-[var(--adm-demo)]/15 text-[var(--adm-demo)]' : 'bg-[var(--adm-users)]/15 text-[var(--adm-green-text)]'}`}
        >
          <Icon name={icon} />
        </span>
        {title}
      </h2>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col">
            <dt className="text-sm text-[var(--adm-muted)]">{s.label}</dt>
            <dd className={`text-2xl font-medium tabular-nums ${s.tone ? toneClass[s.tone] : ''}`}>
              {typeof s.value === 'number' ? <CountUp value={s.value} /> : s.value}
            </dd>
            {s.note ? <dd className="text-xs text-[var(--adm-muted)]">{s.note}</dd> : null}
            {s.source ? (
              <dd className="font-mono text-[11px] text-[var(--adm-faint)]">
                <bdi>{s.source}</bdi>
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </section>
  );
}
