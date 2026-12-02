'use client';

import { Button } from '@/components/ui/Button';

/** "הדפס או שמור כ־PDF": the browser's own print dialog (design §10: no server-side PDF). */
export function PrintButton() {
  return (
    <Button variant="primary" className="px-5 print:hidden" onClick={() => window.print()}>
      הדפס או שמור כ־PDF
    </Button>
  );
}
