'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from 'react';
import { addNote, deleteNote, updateNote } from '@/app/(app)/courses/note-actions';
import { Button } from '@/components/ui/Button';
import { toast } from '@/components/ui/Toaster';
import { activityText, actorText, type ActivityRow } from '@/domain/activity';
import { formatDue } from '@/domain/format-due';

/** A note as stored. */
export type NoteRow = { id: string; body: string; created_at: string; updated_at: string };

/** Asks the notes cube to focus its field ("רשום הערה" in the header). */
export const FOCUS_NOTE_EVENT = 'notes:focus';

/** "הערות": newest first; add, edit and delete (with a confirm). Long notes keep their line breaks. */
export function NotesPanel({ courseId, notes }: { courseId: string; notes: NoteRow[] }) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [editing, setEditing] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  useEffect(() => {
    const focus = () => fieldRef.current?.focus({ preventScroll: true });
    window.addEventListener(FOCUS_NOTE_EVENT, focus);
    return () => window.removeEventListener(FOCUS_NOTE_EVENT, focus);
  }, []);

  const add = (e: FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await addNote(courseId, body, requestId);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setBody('');
      setError(null);
      setRequestId(crypto.randomUUID());
      router.refresh();
      toast('ההערה נשמרה');
    });
  };
  const save = (noteId: string) =>
    start(async () => {
      const r = await updateNote(noteId, courseId, editBody);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setEditing(null);
      router.refresh();
    });
  const remove = (noteId: string) =>
    start(async () => {
      const r = await deleteNote(noteId, courseId);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setConfirming(null);
      router.refresh();
      toast('ההערה נמחקה');
    });

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={add} className="flex flex-col gap-2" aria-busy={pending}>
        <label htmlFor={id} className="text-sm font-medium">
          הערה חדשה
        </label>
        <textarea
          ref={fieldRef}
          id={id}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={3}
          maxLength={5000}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-h-24 rounded-[10px] border border-checkbox-border bg-white p-3"
        />
        {error ? (
          <p id={`${id}-error`} className="text-sm font-medium text-danger">
            {error}
          </p>
        ) : null}
        <Button type="submit" variant="primary" disabled={pending || !body.trim()} className="self-start">
          שמור הערה
        </Button>
      </form>

      {notes.length === 0 ? (
        <p className="text-text-muted">עדיין אין הערות לקורס הזה.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-separator">
          {notes.map((n) => (
            <li key={n.id} className="flex flex-col gap-2 py-3">
              <p className="text-sm tabular-nums text-text-muted">
                {formatDue(n.created_at)}
                {n.updated_at > n.created_at ? ' · נערכה' : ''}
              </p>
              {editing === n.id ? (
                <div className="flex flex-col gap-2">
                  <label className="sr-only" htmlFor={`${id}-${n.id}`}>
                    עריכת הערה
                  </label>
                  <textarea
                    id={`${id}-${n.id}`}
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                    rows={3}
                    maxLength={5000}
                    className="min-h-24 rounded-[10px] border border-checkbox-border bg-white p-3"
                  />
                  <div className="flex gap-2">
                    <Button variant="primary" disabled={pending || !editBody.trim()} onClick={() => save(n.id)}>
                      שמור
                    </Button>
                    <Button variant="ghost" onClick={() => setEditing(null)}>
                      ביטול
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="whitespace-pre-wrap">{n.body}</p>
              )}
              {editing !== n.id ? (
                <div className="flex flex-wrap gap-1">
                  <Button
                    variant="ghost"
                    className="px-2 text-sm"
                    onClick={() => {
                      setEditing(n.id);
                      setEditBody(n.body);
                    }}
                  >
                    ערוך
                  </Button>
                  {confirming === n.id ? (
                    <>
                      <Button variant="dangerGhost" className="px-2 text-sm" disabled={pending} onClick={() => remove(n.id)}>
                        כן, מחק
                      </Button>
                      <Button variant="ghost" className="px-2 text-sm" onClick={() => setConfirming(null)}>
                        לא
                      </Button>
                    </>
                  ) : (
                    <Button variant="dangerGhost" className="px-2 text-sm" onClick={() => setConfirming(n.id)}>
                      מחק
                    </Button>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One activity entry: what happened, when and by whom. */
const activityRow = (r: ActivityRow, courseNames?: Map<string, string>) => (
  <li key={r.id} className="flex flex-col gap-0.5 py-2">
    <span>
      <bdi>{activityText(r)}</bdi>
    </span>
    <span className="text-sm tabular-nums text-text-muted">
      {formatDue(r.created_at)} · {actorText(r.actor)}
      {courseNames?.get(r.course_id) ? (
        <>
          {' '}
          · <bdi>{courseNames.get(r.course_id)}</bdi>
        </>
      ) : null}
    </span>
  </li>
);

/**
 * "פעילות": the course's events, newest first, each saying who did it. With `limit`, only the
 * latest rows show and the rest wait inside "כל הפעילות (N)".
 */
export function ActivityList({ rows, courseNames, limit }: { rows: ActivityRow[]; courseNames?: Map<string, string>; limit?: number }) {
  if (rows.length === 0) return <p className="text-text-muted">עדיין אין פעילות.</p>;
  const head = limit === undefined ? rows : rows.slice(0, limit);
  const rest = limit === undefined ? [] : rows.slice(limit);
  return (
    <div className="flex flex-col">
      <ol className="flex flex-col divide-y divide-separator">{head.map((r) => activityRow(r, courseNames))}</ol>
      {rest.length > 0 ? (
        <details className="border-t border-separator">
          <summary className="pressable inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">כל הפעילות ({rows.length})</summary>
          <ol className="flex flex-col divide-y divide-separator">{rest.map((r) => activityRow(r, courseNames))}</ol>
        </details>
      ) : null}
    </div>
  );
}

/** The notes cube on the course page: "רשום הערה" scrolls here. */
export const NOTES_ANCHOR = 'notes';

/** "רשום הערה": scrolls to the notes cube and focuses its field. */
export function WriteNoteButton() {
  return (
    <Button
      variant="secondary"
      className="px-4"
      onClick={() => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        document.getElementById(NOTES_ANCHOR)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
        window.dispatchEvent(new Event(FOCUS_NOTE_EVENT));
      }}
    >
      רשום הערה
    </Button>
  );
}
