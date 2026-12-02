'use client';

import { useRef } from 'react';
import { unsubscribeThisDevice } from '@/components/settings/PushControls';
import { Button } from '@/components/ui/Button';

/** "יציאה": unsubscribes this device from push first (product spec §6), then signs out. */
export function SignOutForm() {
  const ref = useRef<HTMLFormElement>(null);
  const leaving = useRef(false);
  return (
    <form
      ref={ref}
      action="/auth/signout"
      method="post"
      onSubmit={(e) => {
        if (leaving.current) return;
        e.preventDefault();
        leaving.current = true;
        // Never more than a second: signing out does not wait on the push service.
        void Promise.race([unsubscribeThisDevice(), new Promise((r) => setTimeout(r, 1000))]).then(() => ref.current?.requestSubmit());
      }}
    >
      <Button type="submit" variant="secondary">
        יציאה
      </Button>
    </form>
  );
}
