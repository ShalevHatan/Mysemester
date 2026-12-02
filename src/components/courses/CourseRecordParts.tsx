'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { setAssignmentStatus } from '@/app/(app)/actions';
import { setCourseMoodleUrl } from '@/app/(app)/courses/actions';
import { addSheet, deleteSheet, setSheetTarget, toggleSheet } from '@/app/(app)/practice-actions';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { toast } from '@/components/ui/Toaster';

/**
 * Tabs that keep the chosen tab in the URL (?tab=). Arrow keys move between tabs (RTL: the
 * next tab is to the left), Home/End jump to the ends.
 */
export function Tabs({ label, tabs, initial }: { label: string; tabs: { key: string; label: string; panel: ReactNode }[]; initial: string }) {
  const [active, setActive] = useState(tabs.some((t) => t.key === initial) ? initial : tabs[0].key);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (key: string, focus = false) => {
    setActive(key);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', key);
    window.history.replaceState(null, '', url);
    if (focus) refs.current[tabs.findIndex((t) => t.key === key)]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const next = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key as 'ArrowLeft' | 'ArrowRight'];
    if (next !== undefined) {
      e.preventDefault();
      select(tabs[(i + next + tabs.length) % tabs.length].key, true);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      select(tabs[e.key === 'Home' ? 0 : tabs.length - 1].key, true);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 border-b border-separator">
        {tabs.map((t, i) => (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            data-tab={t.key}
            id={`${base}-tab-${t.key}`}
            aria-selected={active === t.key}
            aria-controls={`${base}-panel-${t.key}`}
            tabIndex={active === t.key ? 0 : -1}
            onClick={() => select(t.key)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className="pressable -mb-px inline-flex min-h-11 items-center border-b-2 border-transparent px-3 font-medium text-text-muted aria-selected:border-accent aria-selected:text-accent"
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div
          key={t.key}
          role="tabpanel"
          id={`${base}-panel-${t.key}`}
          aria-labelledby={`${base}-tab-${t.key}`}
          hidden={active !== t.key}
          tabIndex={0}
          className="focus-visible:outline-offset-4"
        >
          {active === t.key ? t.panel : null}
        </div>
      ))}
    </div>
  );
}

/** "סמן את הבאה כהושלמה": marks the course's next open item done, with "בטל". */
export function MarkNextDone({ item }: { item: { id: string; title: string; status: string } | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!item) return null;
  const previous = item.status === 'in_progress' ? 'in_progress' : 'not_started';
  const run = () =>
    start(async () => {
      const r = await setAssignmentStatus(item.id, 'done');
      if (r.error) {
        toast.error('לא הצלחנו לשמור. נסה שוב.');
        return;
      }
      router.refresh();
      toast(`"${item.title}" סומנה כהושלמה`, {
        action: {
          label: 'בטל',
          onClick: () => {
            void setAssignmentStatus(item.id, previous).then(() => router.refresh());
          },
        },
      });
    });
  return (
    <Button variant="secondary" onClick={run} disabled={pending} className="px-4">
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
            <a href={url} target="_blank" rel="noopener noreferrer" className={`${'pressable inline-flex min-h-11 items-center gap-1.5 rounded-[10px] bg-accent px-4 font-medium text-white hover:bg-accent-strong'}`}>
              פתח את הקורס ב־Moodle
              <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5" fill="none">
                <path d="M6 3H3.5A.5.5 0 003 3.5v9a.5.5 0 00.5.5h9a.5.5 0 00.5-.5V10M9 3h4v4M13 3L7.5 8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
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
          className="min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal"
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

/** The "תרגולים" tab: sheets with a close box, add, and delete (with "בטל"). */
export function SheetsPanel({
  courseId,
  sheets,
}: {
  courseId: string;
  sheets: { id: string; label: string; topic?: string | null; done: boolean; targetDate?: string | null }[];
}) {
  const router = useRouter();
  const [label, setLabel] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const id = useId();
  const done = sheets.filter((s) => s.done).length;

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    start(async () => {
      const r = await addSheet(courseId, label, requestId);
      if (r.error) {
        toast.error('לא הצלחנו להוסיף. נסה שוב.');
        return;
      }
      setLabel('');
      setRequestId(crypto.randomUUID());
      router.refresh();
    });
  };
  const toggle = (sheetId: string, checked: boolean) =>
    start(async () => {
      const r = await toggleSheet(sheetId, checked);
      if (r.error) toast.error('לא הצלחנו לשמור. נסה שוב.');
      router.refresh();
    });
  const remove = (sheet: { id: string; label: string }) => {
    setHidden((h) => new Set(h).add(sheet.id));
    let undone = false;
    toast(`"${sheet.label}" נמחק`, {
      action: {
        label: 'בטל',
        onClick: () => {
          undone = true;
          setHidden((h) => {
            const n = new Set(h);
            n.delete(sheet.id);
            return n;
          });
        },
      },
      onAutoClose: () => {
        if (!undone) void deleteSheet(sheet.id).then(() => router.refresh());
      },
      onDismiss: () => {
        if (!undone) void deleteSheet(sheet.id).then(() => router.refresh());
      },
    });
  };

  const visible = sheets.filter((s) => !hidden.has(s.id));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text-muted tabular-nums">{sheets.length === 0 ? 'טרם הוזנו דפי תרגול.' : `סגרת ${done} מתוך ${sheets.length} דפים.`}</p>
      {visible.length > 0 ? (
        <ul className="flex flex-col divide-y divide-separator">
          {visible.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              <Checkbox checked={s.done} label={`סגור: ${s.label}`} hideLabel onCheckedChange={(c) => toggle(s.id, c)} />
              <span className="flex min-w-0 flex-1 flex-col">
                <bdi className={s.done ? 'text-text-muted line-through' : ''}>{s.label}</bdi>
                {s.topic ? <bdi className="text-sm text-text-muted">{s.topic}</bdi> : null}
              </span>
              {!s.done ? <TargetField label={s.label} value={s.targetDate ?? null} onSave={(day) => setSheetTarget(s.id, day)} /> : null}
              <Button variant="ghost" aria-label={`מחק ${s.label}`} onClick={() => remove(s)}>
                מחק
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={add} className="flex items-end gap-2">
        <label htmlFor={id} className="flex max-w-sm flex-1 flex-col gap-1 text-sm font-medium">
          דף חדש
          <input
            id={id}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="דף 5"
            maxLength={120}
            className="min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal"
          />
        </label>
        <Button type="submit" variant="primary" disabled={pending || !label.trim()}>
          הוסף
        </Button>
      </form>
    </div>
  );
}

/**
 * "יעד אישי": an optional day to finish by, separate from the due date. A passed target on an
 * open item makes a reminder ("יעד אישי שעבר"). Saved when the field changes.
 */
export function TargetField({ label, value, onSave }: { label: string; value: string | null; onSave: (day: string | null) => Promise<{ error: boolean }> }) {
  const router = useRouter();
  const [day, setDay] = useState(value ?? '');
  const [pending, start] = useTransition();
  const id = useId();
  const save = (next: string) => {
    setDay(next);
    start(async () => {
      const r = await onSave(next || null);
      if (r.error) {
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
      <input
        id={id}
        type="date"
        value={day}
        onChange={(e) => save(e.target.value)}
        aria-busy={pending}
        className="min-h-11 rounded-md border border-checkbox-border bg-white px-2 tabular-nums"
      />
    </span>
  );
}
