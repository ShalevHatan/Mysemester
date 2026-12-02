'use client';

import { useTransition } from 'react';
import { finishWelcome } from '@/app/(app)/welcome/actions';

/**
 * "דלג בינתיים" on the guide's last step: saves that the student has seen the guide, then loads
 * the home page afresh. A full load on purpose: the home page the router remembers from the
 * first sign-in is a redirect back here, and a client navigation replays it (checked in
 * e2e/welcome.spec.ts).
 */
export function SkipWelcome({ className }: { className: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-busy={pending}
      onClick={() => {
        if (pending) return;
        start(async () => {
          await finishWelcome();
          // A full load on purpose (see above): the router would replay the remembered redirect.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign('/');
        });
      }}
      className={className}
    >
      דלג בינתיים
    </button>
  );
}
