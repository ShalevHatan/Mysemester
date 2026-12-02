'use client';

import { useState } from 'react';
import { AllocationDialog } from '@/components/calendar/CalendarDialogs';
import { Button } from '@/components/ui/Button';
import type { StudyTarget } from '@/domain/calendar-view';
import { ManualItemDialog, type ManualCourse } from './ManualItemDialog';

type Kind = 'study' | 'item';

/**
 * "+ זמן לימוד" and "+ משימה / מטלה": each opens its own short form. Study time is the calendar's
 * own form (a day, a duration, an optional hour; study or a lecture to catch up on), so what is
 * planned here shows in the calendar. Focus returns to the button that opened the form (the
 * dialog restores it). Every opening remounts the form (a new `key`), so it starts fresh.
 */
export function QuickAddButtons({ courses, targets, today }: { courses: ManualCourse[]; targets: StudyTarget[]; today: string }) {
  const [open, setOpen] = useState<Kind | null>(null);
  const [opening, setOpening] = useState(0);
  if (courses.length === 0) return null;
  const show = (kind: Kind) => () => {
    setOpening((n) => n + 1);
    setOpen(kind);
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="glass" onClick={show('study')} className="px-4">
        + זמן לימוד
      </Button>
      <Button variant="glass" onClick={show('item')} className="px-4">
        + משימה / מטלה
      </Button>
      <AllocationDialog key={`study-${opening}`} edit={open === 'study' ? { mode: 'new', day: today } : null} onClose={() => setOpen(null)} targets={targets} />
      <ManualItemDialog key={`item-${opening}`} open={open === 'item'} onOpenChange={(next) => setOpen(next ? 'item' : null)} courses={courses} />
    </div>
  );
}
