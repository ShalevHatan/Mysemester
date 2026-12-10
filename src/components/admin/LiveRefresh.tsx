'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const EVERY_MS = 60_000;
// Three missed refreshes: the numbers on screen are no longer live.
const STALE_MS = 3 * EVERY_MS;

/**
 * Re-reads the numbers every minute while the tab is visible, and right away when it comes back.
 * Says how old the numbers are, and stops claiming "live" once a refresh has not landed for 3 minutes.
 */
export function LiveRefresh({ generatedAt }: { generatedAt: string }) {
  const router = useRouter();
  // null until mounted: the server and the browser clocks would disagree on the first render.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const clock = () => setNow(Date.now());
    const refresh = () => {
      clock();
      if (document.visibilityState === 'visible') router.refresh();
    };
    const first = setTimeout(clock, 0);
    const ticks = setInterval(clock, 15_000);
    const refreshes = setInterval(refresh, EVERY_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearTimeout(first);
      clearInterval(ticks);
      clearInterval(refreshes);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router]);

  const age = now === null ? 0 : Math.max(0, now - Date.parse(generatedAt));
  const stale = age > STALE_MS;
  const minutes = Math.floor(age / 60_000);
  const when = minutes < 1 ? 'עודכן עכשיו' : `עודכן לפני ${minutes} דק׳`;

  return (
    <span className={`inline-flex items-center gap-2 text-sm ${stale ? 'text-[var(--adm-danger)]' : 'text-[var(--adm-green-text)]'}`}>
      <span aria-hidden="true" className={`size-2 rounded-full ${stale ? 'bg-[var(--adm-danger)]' : 'adm-pulse bg-[var(--adm-green-text)]'}`} />
      {stale ? `לא מתעדכן · ${when}` : `חי · ${when}`}
      {/* Announced once when it goes stale, not on every minute tick. */}
      <span role="status" className="sr-only">
        {stale ? 'הנתונים בדף הפסיקו להתעדכן' : ''}
      </span>
    </span>
  );
}
