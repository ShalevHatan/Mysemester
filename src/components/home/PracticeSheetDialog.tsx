'use client';

import { useId, useState, useTransition, type FormEvent } from 'react';
import { addSheet } from '@/app/(app)/practice-actions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { MAX_TOPIC } from '@/domain/manual-item';
import type { ManualCourse } from './ManualItemDialog';

const SAVE_FAILED = 'לא הצלחנו לשמור. הפרטים נשארו, נסה שוב.';
const FIELD = 'min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal';
const MAX_LABEL = 120;

type Errors = Partial<Record<'label' | 'courseId', string>>;

/**
 * "הוספת תרגול": a practice sheet with a name, a course and an optional topic. The form keeps its
 * values when a save fails; a repeated save (double click, retry) adds one sheet, through the
 * client_request_id made when it opened. The parent gives it a new `key` for each opening.
 */
export function PracticeSheetDialog({
  open,
  onOpenChange,
  courses,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses: ManualCourse[];
}) {
  const [label, setLabel] = useState('');
  const [courseId, setCourseId] = useState(courses.length === 1 ? courses[0].id : '');
  const [topic, setTopic] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();
  const ids = { label: useId(), course: useId(), topic: useId() };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const found: Errors = {};
    if (label.trim().length === 0) found.label = 'צריך שם';
    if (!courseId) found.courseId = 'בחר קורס';
    if (found.label || found.courseId) {
      setErrors(found);
      // Focus the first field with an error.
      const target = found.label ? ids.label : ids.course;
      requestAnimationFrame(() => document.getElementById(target)?.focus());
      return;
    }
    startTransition(async () => {
      const result = await addSheet(courseId, label, requestId, topic);
      if (result.error) {
        setFailed(true);
        return;
      }
      onOpenChange(false);
      toast('התרגול נוסף');
    });
  };

  const fieldError = (key: keyof Errors, id: string) =>
    errors[key] ? (
      <span id={`${id}-error`} className="text-sm font-medium text-danger">
        {errors[key]}
      </span>
    ) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="הוספת תרגול">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4" aria-busy={pending}>
        <label className="flex flex-col gap-1 text-sm font-medium">
          שם
          <input
            id={ids.label}
            value={label}
            onChange={(e) => {
              setLabel(e.target.value);
              setErrors((x) => ({ ...x, label: undefined }));
            }}
            maxLength={MAX_LABEL}
            autoComplete="off"
            placeholder="למשל: תרגיל 3"
            aria-invalid={errors.label ? true : undefined}
            aria-describedby={errors.label ? `${ids.label}-error` : undefined}
            className={FIELD}
          />
          {fieldError('label', ids.label)}
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          קורס
          <select
            id={ids.course}
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              setErrors((x) => ({ ...x, courseId: undefined }));
            }}
            aria-invalid={errors.courseId ? true : undefined}
            aria-describedby={errors.courseId ? `${ids.course}-error` : undefined}
            className={FIELD}
          >
            <option value="">בחר קורס</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {fieldError('courseId', ids.course)}
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          נושא (לא חובה)
          <input id={ids.topic} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={MAX_TOPIC} autoComplete="off" className={FIELD} />
        </label>

        {failed ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {SAVE_FAILED}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" disabled={pending} className="px-6">
            שמור
          </Button>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            ביטול
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
