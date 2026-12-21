'use client';

import { useId, useState, useTransition, type FormEvent } from 'react';
import { createManualItem, deleteManualItem, updateManualItem } from '@/app/(app)/manual-actions';
import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { Dialog } from '@/components/ui/Dialog';
import { FIELD } from '@/components/ui/field';
import { Select, TimeSelect } from '@/components/ui/Select';
import { toast } from '@/components/ui/Toaster';
import { MAX_TITLE, MAX_TOPIC, toLocalFields, type ManualItemErrors, type ManualItemInput } from '@/domain/manual-item';

/** A course the item can belong to. */
export type ManualCourse = { id: string; name: string };
/** An existing manual item, for "עריכת פריט". */
export type ManualItemValue = { id: string; kind: string; title: string; courseId: string; dueAt: string; dueHasTime?: boolean; topic?: string | null };

const SAVE_FAILED = 'לא הצלחנו לשמור. הפרטים נשארו, נסה שוב.';
const LAST_MINUTE = ['23:59'];

/** The form for a new item; the course is filled in only when there is just one. */
const emptyForm = (courses: ManualCourse[]): ManualItemInput => ({
  // No type until the student picks one: a task or an assignment.
  kind: '',
  title: '',
  courseId: courses.length === 1 ? courses[0].id : '',
  date: '',
  // No hour unless the student gives one: the item is then due on the day.
  time: '',
  topic: '',
});

/** The form filled from an existing item, its due instant back as a Jerusalem date and time. */
const fromItem = (item: ManualItemValue): ManualItemInput => ({
  kind: item.kind,
  title: item.title,
  courseId: item.courseId,
  topic: item.topic ?? '',
  ...toLocalFields(item.dueAt),
  ...(item.dueHasTime === false ? { time: '' } : {}),
});

/**
 * "פריט חדש" / "עריכת פריט": a type the student picks (a task of their own or an assignment; there
 * is no default), a name, a course, an optional topic, a Jerusalem date and an optional time
 * (with none, the item is due on the day). Quizzes arrive from the sync; editing one added before keeps "בוחן" as a choice.
 * The form keeps its values when a save fails; a repeated save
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
  const ids = { kind: useId(), title: useId(), course: useId(), topic: useId(), date: useId(), time: useId(), error: useId() };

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
        toast(item ? 'הפריט עודכן' : form.kind === 'task' ? 'המשימה נוספה' : 'המטלה נוספה');
        return;
      }
      if (result.errors) {
        setErrors(result.errors);
        // Focus the first field with an error.
        const first = (['kind', 'title', 'courseId', 'topic', 'date', 'time'] as const).find((k) => result.errors?.[k]);
        const target = { kind: ids.kind, title: ids.title, courseId: ids.course, topic: ids.topic, date: ids.date, time: ids.time }[first ?? 'title'];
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
        <fieldset className="flex flex-col gap-1" aria-describedby={describedBy('kind', ids.kind)}>
          <legend className="mb-1 text-sm font-medium">סוג</legend>
          <div className="flex gap-2">
            {[
              ['task', 'משימה'],
              ['assignment', 'מטלה'],
              // A quiz is a choice only for one that was added by hand before.
              ...(item?.kind === 'quiz_close' ? [['quiz_close', 'בוחן']] : []),
            ].map(([value, label], i) => (
              <label key={value} className="pressable flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[10px] border border-checkbox-border px-3 has-checked:border-accent has-checked:bg-accent-bg has-checked:font-semibold has-checked:text-accent">
                <input id={i === 0 ? ids.kind : undefined} type="radio" name="kind" value={value} checked={form.kind === value} onChange={() => set('kind')(value)} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
          {fieldError('kind', ids.kind)}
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
          <Select
            id={ids.course}
            value={form.courseId}
            onChange={(e) => set('courseId')(e.target.value)}
            aria-invalid={errors.courseId ? true : undefined}
            aria-describedby={describedBy('courseId', ids.course)}
          >
            <option value="">בחר קורס</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          {fieldError('courseId', ids.course)}
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          נושא (לא חובה)
          <input
            id={ids.topic}
            value={form.topic ?? ''}
            onChange={(e) => set('topic')(e.target.value)}
            maxLength={MAX_TOPIC}
            autoComplete="off"
            aria-invalid={errors.topic ? true : undefined}
            aria-describedby={describedBy('topic', ids.topic)}
            className={FIELD}
          />
          {fieldError('topic', ids.topic)}
        </label>

        <div className="flex gap-3">
          {/* The label stands beside the date field, not around it: the field opens a panel there. */}
          <div className="flex flex-1 flex-col gap-1 text-sm font-medium">
            <label htmlFor={ids.date}>תאריך</label>
            <DateField
              id={ids.date}
              value={form.date}
              onChange={set('date')}
              aria-invalid={errors.date ? true : undefined}
              aria-describedby={describedBy('date', ids.date)}
            />
            {fieldError('date', ids.date)}
          </div>
          <label className="flex w-36 flex-col gap-1 text-sm font-medium">
            שעה (לא חובה)
            <TimeSelect
              id={ids.time}
              value={form.time}
              onChange={(e) => set('time')(e.target.value)}
              emptyLabel="ללא שעה"
              // A hand-in often closes a minute before midnight.
              extra={LAST_MINUTE}
              aria-invalid={errors.time ? true : undefined}
              aria-describedby={errors.time ? `${ids.time}-error` : `${ids.time}-hint`}
            />
            {fieldError('time', ids.time)}
          </label>
        </div>
        <p id={`${ids.time}-hint`} className="-mt-2 text-sm text-text-muted">
          בלי שעה, המועד הוא היום כולו.
        </p>

        {failed ? (
          <p id={ids.error} role="alert" className="text-sm font-medium text-danger">
            {SAVE_FAILED}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" disabled={pending}>
            שמור
          </Button>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            ביטול
          </Button>
          {item ? (
            <Button type="button" variant="dangerGhost" onClick={remove} disabled={pending} className="ms-auto">
              מחק
            </Button>
          ) : null}
        </div>
      </form>
    </Dialog>
  );
}
