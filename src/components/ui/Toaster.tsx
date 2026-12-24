'use client';

import { Toaster as SonnerToaster } from 'sonner';

export { toast } from 'sonner';

/** sonner's own gap from the bottom edge, above the phone's bottom bar (--bottom-nav is 0 where there is none). */
const above = (gap: string) => ({ bottom: `calc(var(--bottom-nav) + ${gap})` });

/** sonner with its default motion, RTL, bottom-center, 5s (long enough to press "בטל"). */
export function Toaster() {
  return (
    <SonnerToaster
      dir="rtl"
      position="bottom-center"
      duration={5000}
      // Both: sonner uses mobileOffset only up to 600px, and the bar is there up to 768px.
      offset={above('24px')}
      mobileOffset={above('16px')}
      containerAriaLabel="התראות"
      toastOptions={{ closeButtonAriaLabel: 'סגירה' }}
    />
  );
}
