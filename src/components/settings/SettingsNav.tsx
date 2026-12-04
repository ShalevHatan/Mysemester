import Link from 'next/link';

const PAGES = [
  { key: 'sources', href: '/settings/sources', label: 'מקורות' },
  { key: 'notifications', href: '/settings/notifications', label: 'תזכורות והתראות' },
  { key: 'appearance', href: '/settings/appearance', label: 'מראה' },
  { key: 'account', href: '/settings/account', label: 'חשבון ופרטיות' },
] as const;

/** The settings pages, side by side. */
export function SettingsNav({ current }: { current: (typeof PAGES)[number]['key'] }) {
  return (
    <nav aria-label="הגדרות" className="flex flex-wrap gap-1 border-b border-separator">
      {PAGES.map((p) => (
        <Link
          key={p.key}
          href={p.href}
          aria-current={p.key === current ? 'page' : undefined}
          className="pressable -mb-px inline-flex min-h-11 items-center border-b-2 border-transparent px-3 font-medium text-text-muted aria-[current=page]:border-accent aria-[current=page]:text-accent"
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
