'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type FormEvent } from 'react';
import { addSheet, deleteSheet } from '@/app/(app)/practice-actions';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/Toaster';
import { MAX_TOPIC } from '@/domain/manual-item';
import { FIELD } from '@/components/ui/field';

/** A practice record, with its day ready to show. */
export type PracticeEntry = { id: string; label: string; topic: string | null; /** "1.12" */ date: string };


/**
 * "מעקב תרגולים שנעשו": the practice the student has done in this course, newest first, each with its
 * topic and day. Above it, a short form records one more: a name and a topic. Deleting hides the
 * row at once and offers "בטל" while the toast is up.
 */
export function PracticeLog({ courseId, entries }: { courseId: string; entries: PracticeEntry[] }) {
  const router = useRouter();
  const [label, setLabel] = useState('');
  const [topic, setTopic] = useState('');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [pending, start] = useTransition();
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const ids = { label: useId(), topic: useId() };

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    start(async () => {
      const r = await addSheet(courseId, label, requestId, topic);
      if (!r.ok) {
        toast.error('לא הצלחנו להוסיף. נסה שוב.');
        return;
      }
      setLabel('');
      setTopic('');
      setRequestId(crypto.randomUUID());
      router.refresh();
    });
  };

  const remove = (entry: PracticeEntry) => {
    setHidden((h) => new Set(h).add(entry.id));
    let settled = false;
    const commit = () => {
      if (settled) return;
      settled = true;
      void deleteSheet(entry.id).then(() => router.refresh());
    };
    toast(`"${entry.label}" נמחק`, {
      action: {
        label: 'בטל',
        onClick: () => {
          settled = true;
          setHidden((h) => {
            const n = new Set(h);
            n.delete(entry.id);
            return n;
          });
        },
      },
      onAutoClose: commit,
      onDismiss: commit,
    });
  };

  const shown = entries.filter((e) => !hidden.has(e.id));

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={add} className="flex flex-wrap items-end gap-2" aria-busy={pending}>
        <label htmlFor={ids.label} className="flex min-w-40 flex-1 flex-col gap-1 text-sm font-medium">
          שם התרגול
          <input id={ids.label} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="תרגול 5" maxLength={120} autoComplete="off" className={FIELD} />
        </label>
        <label htmlFor={ids.topic} className="flex min-w-40 flex-1 flex-col gap-1 text-sm font-medium">
          נושא
          <input id={ids.topic} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="רקורסיה" maxLength={MAX_TOPIC} autoComplete="off" className={FIELD} />
        </label>
        <Button type="submit" variant="primary" disabled={pending || !label.trim()}>
          הוסף
        </Button>
      </form>

      {shown.length === 0 ? (
        <p className="text-text-muted">עדיין לא נרשמו תרגולים בקורס הזה.</p>
      ) : (
        <ul aria-label="תרגולים שנעשו" className="flex flex-col divide-y divide-separator">
          {shown.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="flex min-w-40 flex-1 flex-col">
                <bdi className="font-medium">{e.label}</bdi>
                {e.topic ? <bdi className="text-sm text-text-muted">{e.topic}</bdi> : null}
              </span>
              <span className="text-sm tabular-nums text-text-muted">{e.date}</span>
              <Button variant="dangerGhost" aria-label={`מחק ${e.label}`} onClick={() => remove(e)}>
                מחק
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
