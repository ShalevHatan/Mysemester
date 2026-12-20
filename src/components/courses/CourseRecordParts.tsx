'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type FormEvent } from 'react';
import { setAssignmentStatus } from '@/app/(app)/actions';
import { setCourseMoodleUrl } from '@/app/(app)/courses/actions';
import { Button, buttonClasses } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { FIELD } from '@/components/ui/field';
import { Icon } from '@/components/ui/Icon';
import { toast } from '@/components/ui/Toaster';
import { markDoneWithUndo } from './mark-next-done';

/** "סמן את הבאה כהושלמה": marks the course's next open item done, with "בטל". */
export function MarkNextDone({ item }: { item: { id: string; title: string; status: string } | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!item) return null;
  const run = () =>
    start(() =>
      markDoneWithUndo(item, {
        save: setAssignmentStatus,
        refresh: () => router.refresh(),
        failed: () => toast.error('לא הצלחנו לשמור. נסה שוב.'),
        done: (undo) => toast(`"${item.title}" סומנה כהושלמה`, { action: { label: 'בטל', onClick: undo } }),
      }),
    );
  return (
    <Button variant="secondary" onClick={run} disabled={pending}>
      סמן את הבאה כהושלמה
    </Button>
  );
}

/** The course's Moodle link: open it, or save one (a paste from the course page in Moodle). */
export function CourseLink({ courseId, url }: { courseId: string; url: string | null }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(url ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const id = useId();
  const router = useRouter();

  const save = (e: FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await setCourseMoodleUrl(courseId, value);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setEditing(false);
      setError(null);
      router.refresh();
      toast(value.trim() ? 'הקישור נשמר' : 'הקישור הוסר');
    });
  };

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {url ? (
          <>
            <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClasses('primary')}>
              פתח את הקורס ב־Moodle
              <Icon name="external" />
              <span className="sr-only">(בחלון חדש)</span>
            </a>
            <span className="text-sm text-text-muted">ייתכן שתתבקש להתחבר למודל</span>
          </>
        ) : (
          <span className="text-sm text-text-muted">אין קישור לקורס ב־Moodle. העתק אותו מדף הקורס במודל.</span>
        )}
        <Button variant="ghost" className="px-2 text-sm" onClick={() => setEditing(true)}>
          {url ? 'ערוך קישור' : 'הוסף קישור'}
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-2" aria-busy={pending}>
      <label htmlFor={id} className="flex min-w-64 flex-1 flex-col gap-1 text-sm font-medium">
        קישור לקורס ב־Moodle
        <input
          id={id}
          dir="ltr"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="https://moodle27.braude.ac.il/course/view.php?id=…"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={FIELD}
        />
        {error ? (
          <span id={`${id}-error`} className="font-medium text-danger">
            {error}
          </span>
        ) : null}
      </label>
      <Button type="submit" variant="primary" disabled={pending}>
        שמור
      </Button>
      <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
        ביטול
      </Button>
    </form>
  );
}

/**
 * "יעד אישי": an optional day to finish by, separate from the due date. A passed target on an
 * open item makes a reminder ("יעד אישי שעבר"). Saved when the field changes.
 */
export function TargetField({ label, value, onSave }: { label: string; value: string | null; onSave: (day: string | null) => Promise<{ ok: boolean }> }) {
  const router = useRouter();
  const [day, setDay] = useState(value ?? '');
  const [pending, start] = useTransition();
  const id = useId();
  const save = (next: string) => {
    setDay(next);
    start(async () => {
      const r = await onSave(next || null);
      if (!r.ok) {
        toast.error('לא הצלחנו לשמור את היעד. נסה שוב.');
        setDay(value ?? '');
        return;
      }
      router.refresh();
    });
  };
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <label htmlFor={id} className="text-text-muted">
        יעד אישי<span className="sr-only"> ל{label}</span>
      </label>
      <DateField id={id} value={day} onChange={save} clearable aria-busy={pending} className="min-w-40" />
    </span>
  );
}
