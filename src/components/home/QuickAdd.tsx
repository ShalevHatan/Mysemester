'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ManualItemDialog, type ManualCourse } from './ManualItemDialog';
import { PracticeSheetDialog } from './PracticeSheetDialog';

type Kind = 'sheet' | 'assignment';

/**
 * "+ תרגול" and "+ מטלה": each opens its own short form. Focus returns to the button that opened
 * it (the dialog restores it). Every opening remounts the form (a new `key`), so it starts fresh.
 */
export function QuickAddButtons({ courses }: { courses: ManualCourse[] }) {
  const [open, setOpen] = useState<Kind | null>(null);
  const [opening, setOpening] = useState(0);
  if (courses.length === 0) return null;
  const show = (kind: Kind) => () => {
    setOpening((n) => n + 1);
    setOpen(kind);
  };
  const onOpenChange = (kind: Kind) => (next: boolean) => setOpen(next ? kind : null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" onClick={show('sheet')} className="px-4">
        + תרגול
      </Button>
      <Button variant="secondary" onClick={show('assignment')} className="px-4">
        + מטלה
      </Button>
      <PracticeSheetDialog key={`sheet-${opening}`} open={open === 'sheet'} onOpenChange={onOpenChange('sheet')} courses={courses} />
      <ManualItemDialog key={`assignment-${opening}`} open={open === 'assignment'} onOpenChange={onOpenChange('assignment')} courses={courses} />
    </div>
  );
}
