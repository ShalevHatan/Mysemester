'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const EVERY_MS = 60_000;

/** Re-reads the numbers every minute while the tab is visible, and right away when it comes back. */
export function LiveRefresh({ label }: { label: string }) {
  const router = useRouter();

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    const id = setInterval(tick, EVERY_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [router]);

  return (
    <span className="inline-flex items-center gap-2 text-sm text-[var(--adm-green-text)]">
      <span aria-hidden="true" className="adm-pulse size-2 rounded-full bg-[var(--adm-users)]" />
      {label}
    </span>
  );
}
