'use client';

import { Toaster as SonnerToaster } from 'sonner';

export { toast } from 'sonner';

/** sonner with its default motion, RTL, bottom-center, 5s (long enough to press "בטל"). */
export function Toaster() {
  return (
    <SonnerToaster
      dir="rtl"
      position="bottom-center"
      duration={5000}
      containerAriaLabel="התראות"
      toastOptions={{ closeButtonAriaLabel: 'סגירה' }}
    />
  );
}
