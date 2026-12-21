import { formatDue } from './format-due';

/** An entry of a course's activity log, as stored. What `details` holds depends on `kind` (see activityText). */
export type ActivityRow = {
  id: string;
  course_id: string;
  kind: string;
  actor: string;
  title: string | null;
  details: unknown;
  created_at: string;
};

const STATUS: Record<string, string> = {
  not_started: 'לא התחלתי',
  in_progress: 'בעבודה',
  done: 'סומנה כהושלמה',
  not_relevant: 'לא רלוונטי',
};

/** The value when it is text, else null. */
const str = (v: unknown) => (typeof v === 'string' ? v : null);
/** A text field of `details`, or null: `details` is free-form JSON, so nothing about it is assumed. */
const field = (details: unknown, key: string) => (details && typeof details === 'object' ? str((details as Record<string, unknown>)[key]) : null);

/** One activity entry as a sentence: what happened, to what, and the old and new values. */
export function activityText(row: ActivityRow): string {
  const t = row.title ?? '';
  switch (row.kind) {
    case 'item_added': {
      const due = field(row.details, 'due_at');
      const quiz = field(row.details, 'kind') === 'quiz_close';
      const added = quiz ? 'בוחן נוסף' : 'מטלה נוספה';
      const how = field(row.details, 'source') === 'manual' ? 'ידנית' : 'מ־Moodle';
      return `${added} ${how}: ${t}${due ? ` (עד ${formatDue(due)})` : ''}`;
    }
    case 'due_changed': {
      const from = field(row.details, 'from');
      const to = field(row.details, 'to');
      return `המועד של ${t} השתנה${from ? ` מ־${formatDue(from)}` : ''}${to ? ` ל־${formatDue(to)}` : ''}`;
    }
    case 'status_changed': {
      const to = STATUS[field(row.details, 'to') ?? ''] ?? 'מצב אחר';
      return `${t}: ${to}`;
    }
    case 'item_removed':
      return `${t} הוסרה`;
    case 'sheet_added':
      return `תרגול נרשם: ${t}`;
    case 'sheet_closed':
      return `דף תרגול נסגר: ${t}`;
    case 'sheet_reopened':
      return `דף תרגול נפתח מחדש: ${t}`;
    case 'note_added':
      // Newer entries keep no note text (security audit, 11 Dec 2026); older ones were cleared.
      return t ? `הערה: ${t}` : 'נוספה הערה';
    case 'courses_merged':
      return `הקורס ${t} אוחד לקורס הזה`;
    default:
      return t;
  }
}

/** "מהסנכרון" or "שלך". */
export const actorText = (actor: string) => (actor === 'sync' ? 'מהסנכרון' : 'שלך');
