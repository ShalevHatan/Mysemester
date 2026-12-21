import { isOverdue, type HomeItem } from './assignment-status';
import { addDays, slotInstant } from './calendar';
import { jerusalemDay } from './jerusalem-day';

/** The reasons a reminder is made. The student turns each one on or off, under the label below. */
export const REMINDER_TYPES = ['due_tomorrow', 'overdue_open', 'target_passed'] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];
export const REMINDER_TYPE_LABEL: Record<ReminderType, string> = {
  due_tomorrow: 'מטלה שמועד ההגשה שלה מחר',
  overdue_open: 'מטלה שמועדה עבר והיא עדיין פתוחה',
  target_passed: 'יעד אישי שעבר',
};

/** The rows reminders are worked out from. */
export type ReminderInput = {
  courses: { id: string; name: string }[];
  items: (HomeItem & { course_id: string; target_date?: string | null })[];
  states: { reminder_key: string; snoozed_until: string | null; snooze_count: number }[];
  settings: { reminder_type: string; enabled: boolean }[];
};

/** One reminder, to show in the app or to push. */
export type Reminder = {
  /** `reason:itemId:date` — one instance per item, reason and date (design §7). */
  key: string;
  /** The key plus the snooze count: a snoozed reminder may be pushed again (design §7). */
  deliveryKey: string;
  reason: ReminderType;
  itemKind: 'assignment' | 'sheet';
  itemId: string;
  courseId: string;
  courseName: string;
  title: string;
  /** The day the reason is about (due day or target day). */
  date: string;
  /** Imported from Moodle: the reminder depends on the sync being fresh. */
  imported: boolean;
  text: string;
  /** The line under the text: why it fired, about the same day as the text. */
  detail: string;
};

/** The day-before reminder starts at this Jerusalem wall-clock time on the day before the due day. */
export const DUE_TOMORROW_TIME = '07:30';

/**
 * Reminders that are active now: an open item due tomorrow (from 07:30 the day before until the
 * deadline), an open item past its due date, or a passed personal target on an open item. Snoozed ones wait until their time; a type the student turned off makes
 * none. Pure and deterministic, so a refresh (or the push job) always finds the same instances.
 */
export function activeReminders(input: ReminderInput, now: number): Reminder[] {
  const today = jerusalemDay(new Date(now));
  const off = new Set(input.settings.filter((s) => !s.enabled).map((s) => s.reminder_type));
  const states = new Map(input.states.map((s) => [s.reminder_key, s]));
  const courseName = new Map(input.courses.map((c) => [c.id, c.name]));
  const out: Reminder[] = [];

  const push = (r: Omit<Reminder, 'key' | 'deliveryKey' | 'courseName' | 'detail'> & { detail?: string }) => {
    if (off.has(r.reason)) return;
    const key = `${r.reason}:${r.itemId}:${r.date}`;
    const state = states.get(key);
    if (state?.snoozed_until && Date.parse(state.snoozed_until) > now) return;
    out.push({ detail: REMINDER_TYPE_LABEL[r.reason], ...r, key, deliveryKey: `${key}:${state?.snooze_count ?? 0}`, courseName: courseName.get(r.courseId) ?? '' });
  };

  for (const item of input.items) {
    if (item.removed_at || item.kind === 'quiz_open') continue;
    const open = item.status === 'not_started' || item.status === 'in_progress';
    const imported = item.source === 'moodle';
    if (isOverdue(item, now)) {
      push({
        reason: 'overdue_open',
        itemKind: 'assignment',
        itemId: item.id,
        courseId: item.course_id,
        title: item.title,
        date: jerusalemDay(item.due_at),
        imported,
        text: `המועד של ${item.title} עבר, והיא עדיין פתוחה`,
      });
      continue;
    }
    const dueDay = jerusalemDay(item.due_at);
    // The type's name says "מחר", but the reminder lives on through the due day itself.
    const when = dueDay === today ? 'היום' : 'מחר';
    if (open && !item.pre_connection && slotInstant(addDays(dueDay, -1), DUE_TOMORROW_TIME).getTime() <= now) {
      push({
        reason: 'due_tomorrow',
        itemKind: 'assignment',
        itemId: item.id,
        courseId: item.course_id,
        title: item.title,
        date: dueDay,
        imported,
        text: `ההגשה של ${item.title} ${when}`,
        detail: `מטלה שמועד ההגשה שלה ${when}`,
      });
    }
    if (open && item.target_date && item.target_date < today && !item.pre_connection) {
      push({
        reason: 'target_passed',
        itemKind: 'assignment',
        itemId: item.id,
        courseId: item.course_id,
        title: item.title,
        date: item.target_date,
        imported: false,
        text: `היעד האישי ל${item.title} עבר`,
      });
    }
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'he'));
}
