'use client';

import { useId, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import {
  cancelOccurrence,
  createAllocation,
  createBlock,
  deleteAllocation,
  deleteBlock,
  hideSession,
  moveOccurrence,
  restoreSession,
  updateAllocation,
  type CalendarResult,
  type Conflict,
  type SessionMeeting,
} from '@/app/(app)/calendar/actions';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/Toaster';
import { MAX_NOTE } from '@/domain/calendar-input';
import type { StudyTarget } from '@/domain/calendar-view';

const FIELD = 'min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal';
const SAVE_FAILED = 'לא הצלחנו לשמור. הפרטים נשארו, נסה שוב.';

const shortDate = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return `${d}.${m}`;
};

/** A labelled field with its error underneath, tied by aria-describedby. */
function Field({
  label,
  error,
  children,
  className = '',
}: {
  label: string;
  error?: string;
  children: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className={`flex flex-col gap-1 text-sm font-medium ${className}`}>
      {label}
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-error` : undefined })}
      {error ? (
        <span id={`${id}-error`} className="text-sm font-medium text-danger">
          {error}
        </span>
      ) : null}
    </label>
  );
}

/** "חופף ל־…": what the slot overlaps, with "שמור בכל זאת" and "ערוך". */
function Conflicts({ conflicts, onForce, onEdit, pending }: { conflicts: Conflict[]; onForce: () => void; onEdit: () => void; pending: boolean }) {
  const shown = conflicts.slice(0, 5);
  return (
    <div role="alert" className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning-bg p-3">
      <p className="font-semibold text-warning">הזמן הזה חופף ל:</p>
      <ul className="flex flex-col gap-1 text-sm">
        {shown.map((c, i) => (
          <li key={i}>
            <bdi>{c.title}</bdi>
            <span className="tabular-nums text-text-muted">
              {' '}
              · {shortDate(c.date)}{' '}
              <span dir="ltr">
                {c.start}–{c.end}
              </span>
            </span>
            <span className="text-text-muted"> · {c.meta}</span>
          </li>
        ))}
        {conflicts.length > shown.length ? <li className="text-text-muted">ועוד {conflicts.length - shown.length}</li> : null}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={onForce} disabled={pending}>
          שמור בכל זאת
        </Button>
        <Button type="button" variant="ghost" onClick={onEdit}>
          ערוך
        </Button>
      </div>
    </div>
  );
}

/** Shared state for a dialog that saves through a CalendarResult action. */
function useSave(onClose: () => void, savedText: string) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<CalendarResult>, text = savedText) => {
    if (pending) return;
    startTransition(async () => {
      const r = await action();
      if (r.ok) {
        onClose();
        toast(text);
        return;
      }
      setErrors(r.errors ?? {});
      setConflicts(r.conflicts ?? null);
      setFailed(Boolean(r.failed));
    });
  };
  const clearConflicts = () => setConflicts(null);
  return { errors, conflicts, failed, pending, run, clearConflicts };
}

// Study time -------------------------------------------------------------------------------

export type AllocationEdit =
  | { mode: 'new'; day: string }
  | { mode: 'edit'; id: string; title: string; day: string; start: string; minutes: number; note: string | null };

/**
 * "קבע זמן למידה" / editing a session: what the time is for (study, or a lecture to catch up on),
 * the target (new only), an optional topic, day, duration and an optional start.
 */
export function AllocationDialog({ edit, onClose, targets }: { edit: AllocationEdit | null; onClose: () => void; targets: StudyTarget[] }) {
  const isEdit = edit?.mode === 'edit';
  const [target, setTarget] = useState('');
  const [day, setDay] = useState(edit?.day ?? '');
  const [hours, setHours] = useState(isEdit ? String(Math.floor(edit.minutes / 60)) : '1');
  const [minutes, setMinutes] = useState(isEdit ? String(edit.minutes % 60) : '0');
  const [start, setStart] = useState(isEdit ? edit.start : '');
  const [kind, setKind] = useState<'study' | 'lecture'>('study');
  const [note, setNote] = useState(isEdit ? (edit.note ?? '') : '');
  const [requestId] = useState(() => crypto.randomUUID());
  const s = useSave(onClose, isEdit ? 'זמן הלמידה עודכן' : 'זמן הלמידה נשמר');

  const save = (force: boolean) => {
    if (!edit) return;
    if (edit.mode === 'edit') {
      s.run(() => updateAllocation(edit.id, { day, hours, minutes, start, note }, force));
    } else {
      const [targetKind, id] = target.split(':');
      s.run(() => createAllocation({ targetKind: targetKind ?? '', targetId: id ?? '', day, hours, minutes, start, kind, note }, requestId, force));
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save(false);
  };
  const groups: { kind: StudyTarget['kind']; label: string }[] = [
    { kind: 'assignment', label: 'מטלות פתוחות' },
    { kind: 'course', label: 'קורס (למידה כללית)' },
  ];

  return (
    <Dialog open={edit !== null} onOpenChange={(o) => !o && onClose()} title={isEdit ? 'זמן למידה' : 'קבע זמן למידה'} description={isEdit ? edit.title : undefined}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4" aria-busy={s.pending}>
        {!isEdit ? (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-medium">מה עושים</legend>
            <div className="flex gap-2">
              {(
                [
                  ['study', 'לימוד'],
                  ['lecture', 'השלמת הרצאה'],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className="pressable flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md border border-checkbox-border px-3 has-checked:border-accent has-checked:bg-accent-bg has-checked:font-semibold has-checked:text-accent"
                >
                  <input type="radio" name="allocation-kind" value={value} checked={kind === value} onChange={() => setKind(value)} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        {!isEdit ? (
          <Field label={kind === 'lecture' ? 'של איזה קורס' : 'על מה לעבוד'} error={s.errors.target}>
            {(p) => (
              <select {...p} value={target} onChange={(e) => setTarget(e.target.value)} className={FIELD}>
                <option value="">בחר מטלה או קורס</option>
                {groups.map((g) => {
                  const items = targets.filter((t) => t.kind === g.kind);
                  return items.length > 0 ? (
                    <optgroup key={g.kind} label={g.label}>
                      {items.map((t) => (
                        <option key={t.id} value={`${t.kind}:${t.id}`}>
                          {t.label}
                        </option>
                      ))}
                    </optgroup>
                  ) : null;
                })}
              </select>
            )}
          </Field>
        ) : null}
        <Field label="נושא (לא חובה)" error={s.errors.note}>
          {(p) => (
            <input {...p} value={note} onChange={(e) => setNote(e.target.value)} maxLength={MAX_NOTE} autoComplete="off" placeholder={kind === 'lecture' ? 'הרצאה 5' : 'פרק 3'} className={FIELD} />
          )}
        </Field>
        <Field label="יום" error={s.errors.day}>
          {(p) => <input {...p} type="date" value={day} onChange={(e) => setDay(e.target.value)} className={`${FIELD} tabular-nums`} />}
        </Field>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">משך</legend>
          <div className="flex gap-3">
            <Field label="שעות" className="flex-1">
              {(p) => (
                <input {...p} type="number" inputMode="numeric" min={0} max={12} value={hours} onChange={(e) => setHours(e.target.value)} className={`${FIELD} tabular-nums`} />
              )}
            </Field>
            <Field label="דקות" className="flex-1">
              {(p) => (
                <select {...p} value={minutes} onChange={(e) => setMinutes(e.target.value)} className={`${FIELD} tabular-nums`}>
                  {['0', '15', '30', '45'].map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                  {!['0', '15', '30', '45'].includes(minutes) ? <option value={minutes}>{minutes}</option> : null}
                </select>
              )}
            </Field>
          </div>
          {s.errors.duration ? <span className="text-sm font-medium text-danger">{s.errors.duration}</span> : null}
        </fieldset>
        <Field label="שעת התחלה (לא חובה)" error={s.errors.start}>
          {(p) => <input {...p} type="time" value={start} onChange={(e) => setStart(e.target.value)} className={`${FIELD} w-40 tabular-nums`} />}
        </Field>
        <p className="-mt-2 text-sm text-text-muted">בלי שעה, הזמן נשמר תחת ״טרם נקבעה שעה״ ונספר בסיכום היומי.</p>

        {s.conflicts ? <Conflicts conflicts={s.conflicts} pending={s.pending} onForce={() => save(true)} onEdit={s.clearConflicts} /> : null}
        {s.failed ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {SAVE_FAILED}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" disabled={s.pending} className="px-6">
            שמור
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            ביטול
          </Button>
          {edit?.mode === 'edit' ? (
            <Button type="button" variant="ghost" className="ms-auto text-danger" disabled={s.pending} onClick={() => s.run(() => deleteAllocation(edit.id), 'זמן הלמידה הוסר')}>
              הסר
            </Button>
          ) : null}
        </div>
      </form>
    </Dialog>
  );
}

// Busy blocks ---------------------------------------------------------------------------------

/** "זמן תפוס": a title ("תפוס" by default), a day, hours, and optionally weekly until a date. */
export function BlockDialog({ open, day, onClose }: { open: boolean; day: string; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(day);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [weekly, setWeekly] = useState(false);
  const [until, setUntil] = useState('');
  const [requestId] = useState(() => crypto.randomUUID());
  const s = useSave(onClose, 'הזמן התפוס נשמר');
  const save = (force: boolean) =>
    s.run(() => createBlock({ title, date, start, end, repeatsWeekly: weekly, repeatUntil: until }, requestId, force));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="זמן תפוס">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
        noValidate
        className="flex flex-col gap-4"
        aria-busy={s.pending}
      >
        <Field label="כותרת (לא חובה)" error={s.errors.title}>
          {(p) => <input {...p} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="תפוס" maxLength={80} autoComplete="off" className={FIELD} />}
        </Field>
        <Field label="יום" error={s.errors.date}>
          {(p) => <input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${FIELD} tabular-nums`} />}
        </Field>
        <div className="flex gap-3">
          <Field label="משעה" error={s.errors.start} className="flex-1">
            {(p) => <input {...p} type="time" value={start} onChange={(e) => setStart(e.target.value)} className={`${FIELD} tabular-nums`} />}
          </Field>
          <Field label="עד שעה" error={s.errors.end} className="flex-1">
            {(p) => <input {...p} type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={`${FIELD} tabular-nums`} />}
          </Field>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
          חוזר כל שבוע
        </label>
        {weekly ? (
          <Field label="עד תאריך" error={s.errors.repeatUntil}>
            {(p) => <input {...p} type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={`${FIELD} tabular-nums`} />}
          </Field>
        ) : null}

        {s.conflicts ? <Conflicts conflicts={s.conflicts} pending={s.pending} onForce={() => save(true)} onEdit={s.clearConflicts} /> : null}
        {s.failed ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {SAVE_FAILED}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={s.pending} className="px-6">
            שמור
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            ביטול
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export type OccurrenceEdit = { blockId: string; originalDate: string; title: string; date: string; start: string; end: string; repeats: boolean };

/** Hidden where a mouse drags in the week grid (CalendarView); shown where nothing is dragged: a phone, a touch screen. */
const BY_DRAG = 'lg:pointer-fine:hidden';

/**
 * One busy-block occurrence: move it, cancel it (weekly), or delete the whole block. One meeting of
 * a weekly block is moved by dragging it, and where that can be done this only says so (BY_DRAG).
 */
export function OccurrenceDialog({ edit, onClose }: { edit: OccurrenceEdit | null; onClose: () => void }) {
  const [date, setDate] = useState(edit?.date ?? '');
  const [start, setStart] = useState(edit?.start ?? '');
  const [end, setEnd] = useState(edit?.end ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const s = useSave(onClose, 'המופע הוזז');
  const save = (force: boolean) => edit && s.run(() => moveOccurrence(edit.blockId, edit.originalDate, { date, start, end }, force));

  return (
    <Dialog
      open={edit !== null}
      onOpenChange={(o) => !o && onClose()}
      title={edit?.title ?? ''}
      description={edit ? (edit.repeats ? `זמן תפוס שבועי · המופע של ${shortDate(edit.originalDate)}` : 'זמן תפוס חד־פעמי') : undefined}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
        noValidate
        className="flex flex-col gap-4"
        aria-busy={s.pending}
      >
        {edit?.repeats ? <p className="hidden text-sm text-text-muted lg:pointer-fine:block">כדי להזיז את המופע הזה, גרור אותו בלוח. שאר הסדרה נשארת בשעות שלה.</p> : null}
        <div className={`flex flex-col gap-4 ${edit?.repeats ? BY_DRAG : ''}`}>
          <p className="text-sm text-text-muted">{edit?.repeats ? 'שינוי כאן חל על המופע הזה בלבד. שאר הסדרה נשארת בשעות שלה.' : 'הזז את הזמן התפוס ליום או לשעות אחרים.'}</p>
          <Field label="יום" error={s.errors.date}>
            {(p) => <input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${FIELD} tabular-nums`} />}
          </Field>
          <div className="flex gap-3">
            <Field label="משעה" error={s.errors.start} className="flex-1">
              {(p) => <input {...p} type="time" value={start} onChange={(e) => setStart(e.target.value)} className={`${FIELD} tabular-nums`} />}
            </Field>
            <Field label="עד שעה" error={s.errors.end} className="flex-1">
              {(p) => <input {...p} type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={`${FIELD} tabular-nums`} />}
            </Field>
          </div>

          {s.conflicts ? <Conflicts conflicts={s.conflicts} pending={s.pending} onForce={() => save(true)} onEdit={s.clearConflicts} /> : null}
        </div>
        {s.failed ? (
          <p role="alert" className="text-sm font-medium text-danger">
            {SAVE_FAILED}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" disabled={s.pending} className={`px-6 ${edit?.repeats ? BY_DRAG : ''}`}>
            {edit?.repeats ? 'הזז את המופע' : 'שמור'}
          </Button>
          {edit?.repeats ? (
            <Button type="button" variant="secondary" disabled={s.pending} onClick={() => s.run(() => cancelOccurrence(edit.blockId, edit.originalDate), 'המופע בוטל')}>
              בטל את המופע
            </Button>
          ) : null}
          {confirmDelete ? (
            <Button type="button" variant="ghost" className="ms-auto text-danger" disabled={s.pending} onClick={() => edit && s.run(() => deleteBlock(edit.blockId), 'הזמן התפוס נמחק')}>
              {edit?.repeats ? 'כן, מחק את כל הסדרה' : 'כן, מחק'}
            </Button>
          ) : (
            <Button type="button" variant="ghost" className="ms-auto text-danger" onClick={() => setConfirmDelete(true)}>
              {edit?.repeats ? 'מחק את הסדרה' : 'מחק'}
            </Button>
          )}
        </div>
      </form>
    </Dialog>
  );
}

/** A class meeting where it shows now (`date`, `start`, `end`), and as the Yedion has it (`session`), which is how it is removed. */
export type SessionEdit = { session: SessionMeeting; title: string; meta: string; date: string; start: string; end: string };

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const dayName = (day: string) => DAY_NAMES[new Date(`${day}T12:00:00Z`).getUTCDay()];

/**
 * A class session from the Yedion: remove this meeting from the calendar, or every meeting of its
 * weekly series. Nothing changes in the Yedion; "הוסרו מהיומן" (and "בטל" on the toast) bring it back.
 */
export function SessionDialog({ edit, onClose }: { edit: SessionEdit | null; onClose: () => void }) {
  const [confirmSeries, setConfirmSeries] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const remove = (scope: 'one' | 'series') => {
    if (!edit || pending) return;
    startTransition(async () => {
      const r = await hideSession({ ...edit.session, scope });
      if (!r.ok) {
        setFailed(true);
        return;
      }
      onClose();
      const id = r.id;
      toast(scope === 'series' ? 'כל המפגשים הוסרו מהיומן' : 'המפגש הוסר מהיומן', {
        action: id
          ? {
              label: 'בטל',
              onClick: async () => {
                const back = await restoreSession(id);
                toast(back.ok ? 'הוחזר ליומן' : 'לא הצלחנו להחזיר. נסה שוב.');
              },
            }
          : undefined,
      });
    });
  };

  return (
    <Dialog open={edit !== null} onOpenChange={(o) => !o && onClose()} title={edit?.title ?? ''} description={edit?.meta}>
      <div className="flex flex-col gap-4" aria-busy={pending}>
        {edit ? (
          <p className="tabular-nums">
            יום {dayName(edit.date)} {shortDate(edit.date)},{' '}
            <span dir="ltr">
              {edit.start}–{edit.end}
            </span>
          </p>
        ) : null}
        <p className="text-sm text-text-muted">
          השיעור הגיע מתחנת המידע. אפשר להסיר אותו מהיומן שלך, ולהחזיר אותו בכל רגע מ״הוסרו מהיומן״.
        </p>
        {confirmSeries && edit ? (
          <p role="alert" className="text-sm font-medium">
            להסיר את כל המפגשים של יום {dayName(edit.session.date)} ב־<span dir="ltr">{edit.session.start}</span>, גם בשבועות הבאים?
          </p>
        ) : null}
        {failed ? (
          <p role="alert" className="text-sm font-medium text-danger">
            לא הצלחנו להסיר. נסה שוב.
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {confirmSeries ? (
            <>
              <Button type="button" variant="primary" disabled={pending} className="px-4" onClick={() => remove('series')}>
                כן, הסר את כולם
              </Button>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => setConfirmSeries(false)}>
                ביטול
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="primary" disabled={pending} className="px-4" onClick={() => remove('one')}>
                הסר את המפגש הזה
              </Button>
              <Button type="button" variant="secondary" disabled={pending} className="px-4" onClick={() => setConfirmSeries(true)}>
                הסר את כל המפגשים
              </Button>
              <Button type="button" variant="ghost" onClick={onClose}>
                סגור
              </Button>
            </>
          )}
        </div>
      </div>
    </Dialog>
  );
}
