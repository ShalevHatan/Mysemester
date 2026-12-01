'use client';

import { useId, useState, useTransition, type FormEvent } from 'react';
import { createManualItem, deleteManualItem, updateManualItem } from '@/app/(app)/manual-actions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { DEFAULT_TIME, MAX_TITLE, toLocalFields, type ManualItemErrors, type ManualItemInput } from '@/domain/manual-item';

export type ManualCourse = { id: string; name: string };
/** An existing manual item, for "עריכת פריט". */
export type ManualItemValue = { id: string; kind: string; title: string; courseId: string; dueAt: string };

const SAVE_FAILED = 'לא הצלחנו לשמור. הפרטים נשארו, נסה שוב.';
const FIELD = 'min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal';

const emptyForm = (courses: ManualCourse[]): ManualItemInput => ({
  kind: 'assignment',
  title: '',
  courseId: courses.length === 1 ? courses[0].id : '',
  date: '',
  time: DEFAULT_TIME,
});

const fromItem = (item: ManualItemValue): ManualItemInput => ({
  kind: item.kind,
  title: item.title,
  courseId: item.courseId,
  ...toLocalFields(item.dueAt),
});

/**
 * "פריט חדש" / "עריכת פריט": an assignment or a quiz with a name, a course and a Jerusalem date
 * and time (23:59 by default). The form keeps its values when a save fails; a repeated save
 * (double click, retry) creates one row, through the client_request_id made when it opened.
 * The parent gives it a new `key` for each opening, so every opening starts from a fresh form.
 */
export function ManualItemDialog({
  open,
  onOpenChange,
  courses,
  item = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses: ManualCourse[];
  item?: ManualItemValue | null;
}) {
  const [form, setForm] = useState<ManualItemInput>(() => (item ? fromItem(item) : emptyForm(courses)));
  const [errors, setErrors] = useState<ManualItemErrors>({});
  const [failed, setFailed] = useState(false);
  // Made once per opening: the parent remounts the dialog (a new `key`) each time it opens.
  const [requestId] = useState(() => crypto.randomUUID());
  const [pending, startTransition] = useTransition();
  const ids = { title: useId(), course: useId(), date: useId(), time: useId(), error: useId() };

  const set = (key: keyof ManualItemInput) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    startTransition(async () => {
      const result = item ? await updateManualItem(item.id, form) : await createManualItem(form, requestId);
      if (result.ok) {
        onOpenChange(false);
        toast(item ? 'הפריט עודכן' : 'הפריט נוסף');
        return;
      }
      if (result.errors) {
        setErrors(result.errors);
        // Focus the first field with an error.
        const first = (['title', 'courseId', 'date', 'time'] as const).find((k) => result.errors?.[k]);
        const target = { title: ids.title, courseId: ids.course, date: ids.date, time: ids.time }[first ?? 'title'];
        requestAnimationFrame(() => document.getElementById(target)?.focus());
        return;
      }
      setFailed(true);
    });
  };

  const remove = () => {
    if (!item || pending) return;
    startTransition(async () => {
      const result = await deleteManualItem(item.id);
      if (result.ok) {
        onOpenChange(false);
        toast('הפריט נמחק');
      } else setFailed(true);
    });
  };

  const fieldError = (key: keyof ManualItemErrors, id: string) =>
    errors[key] ? (
      <span id={`${id}-error`} className="text-sm font-medium text-danger">
        {errors[key]}
      </span>
    ) : null;
  const describedBy = (key: keyof ManualItemErrors, id: string) => (errors[key] ? `${id}-error` : undefined);

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={item ? 'עריכת פריט' : 'פריט חדש'}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4" aria-busy={pending}>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">סוג</legend>
          <div className="flex gap-2">
            {(
              [
                ['assignment', 'מטלה'],
                ['quiz_close', 'בוחן'],
              ] as const
            ).map(([value, label]) => (
              <label key={value} className="pressable flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-checkbox-border px-3 has-checked:border-accent has-checked:bg-accent-bg has-checked:font-semibold has-checked:text-accent">
                <input type="radio" name="kind" value={value} checked={form.kind === value} onChange={() => set('kind')(value)} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex flex-col gap-1 text-sm font-medium">
          שם
          <input
            id={ids.title}
            value={form.title}
            onChange={(e) => set('title')(e.target.value)}
            maxLength={MAX_TITLE}
            autoComplete="off"
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={describedBy('title', ids.title)}
            className={FIELD}
          />
          {fieldError('title', ids.title)}
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          קורס
          <select
            id={ids.course}
            value={form.courseId}
            onChange={(e) => set('courseId')(e.target.value)}
            aria-invalid={errors.courseId ? true : undefined}
            aria-describedby={describedBy('courseId', ids.course)}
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

        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1 text-sm font-medium">
            תאריך
            <input
              id={ids.date}
              type="date"
              value={form.date}
              onChange={(e) => set('date')(e.target.value)}
              aria-invalid={errors.date ? true : undefined}
              aria-describedby={describedBy('date', ids.date)}
              className={`${FIELD} tabular-nums`}
            />
            {fieldError('date', ids.date)}
          </label>
          <label className="flex w-32 flex-col gap-1 text-sm font-medium">
            שעה
            <input
              id={ids.time}
              type="time"
              value={form.time}
              onChange={(e) => set('time')(e.target.value)}
              aria-invalid={errors.time ? true : undefined}
              aria-describedby={describedBy('time', ids.time)}
              className={`${FIELD} tabular-nums`}
            />
            {fieldError('time', ids.time)}
          </label>
        </div>

        {failed ? (
          <p id={ids.error} role="alert" className="text-sm font-medium text-danger">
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
          {item ? (
            <Button type="button" variant="ghost" onClick={remove} disabled={pending} className="ms-auto text-danger">
              מחק
            </Button>
          ) : null}
        </div>
      </form>
    </Dialog>
  );
}

/** "+ פריט חדש": opens the dialog; focus returns here after saving (the dialog restores it). */
export function NewItemButton({ courses }: { courses: ManualCourse[] }) {
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  if (courses.length === 0) return null;
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => {
          setOpening((n) => n + 1);
          setOpen(true);
        }}
        className="px-4"
      >
        + פריט חדש
      </Button>
      <ManualItemDialog key={opening} open={open} onOpenChange={setOpen} courses={courses} />
    </>
  );
}
