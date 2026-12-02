import { isOverdue, type HomeItem } from './assignment-status';
import { jerusalemDay } from './jerusalem-day';

export const REMINDER_TYPES = ['overdue_open', 'target_passed'] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];
export const REMINDER_TYPE_LABEL: Record<ReminderType, string> = {
  overdue_open: 'מטלה שמועדה עבר והיא עדיין פתוחה',
  target_passed: 'יעד אישי שעבר',
};

export type ReminderInput = {
  courses: { id: string; name: string }[];
  items: (HomeItem & { course_id: string; target_date?: string | null })[];
  sheets: { id: string; course_id: string; label: string; done_at: string | null; target_date: string | null }[];
  states: { reminder_key: string; snoozed_until: string | null; snooze_count: number }[];
  settings: { reminder_type: string; enabled: boolean }[];
};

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
};

/**
 * Reminders that are active now: an open item past its due date, or a passed personal target on
 * an open item or sheet. Snoozed ones wait until their time; a type the student turned off makes
 * none. Pure and deterministic, so a refresh (or the push job) always finds the same instances.
 */
export function activeReminders(input: ReminderInput, now: number): Reminder[] {
  const today = jerusalemDay(new Date(now));
  const off = new Set(input.settings.filter((s) => !s.enabled).map((s) => s.reminder_type));
  const states = new Map(input.states.map((s) => [s.reminder_key, s]));
  const courseName = new Map(input.courses.map((c) => [c.id, c.name]));
  const out: Reminder[] = [];

  const push = (r: Omit<Reminder, 'key' | 'deliveryKey' | 'courseName'>) => {
    if (off.has(r.reason)) return;
    const key = `${r.reason}:${r.itemId}:${r.date}`;
    const state = states.get(key);
    if (state?.snoozed_until && Date.parse(state.snoozed_until) > now) return;
    out.push({ ...r, key, deliveryKey: `${key}:${state?.snooze_count ?? 0}`, courseName: courseName.get(r.courseId) ?? '' });
  };

  for (const item of input.items) {
    if (item.removed_at || item.kind === 'quiz_open') continue;
    const open = item.status === 'not_started' || item.status === 'in_progress';
    if (isOverdue(item, now)) {
      push({
        reason: 'overdue_open',
        itemKind: 'assignment',
        itemId: item.id,
        courseId: item.course_id,
        title: item.title,
        date: jerusalemDay(item.due_at),
        imported: item.source === 'moodle',
        text: `המועד של ${item.title} עבר, והיא עדיין פתוחה`,
      });
    } else if (open && item.target_date && item.target_date < today && !item.pre_connection) {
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

  for (const sheet of input.sheets) {
    if (sheet.done_at || !sheet.target_date || sheet.target_date >= today) continue;
    push({
      reason: 'target_passed',
      itemKind: 'sheet',
      itemId: sheet.id,
      courseId: sheet.course_id,
      title: sheet.label,
      date: sheet.target_date,
      imported: false,
      text: `היעד האישי ל${sheet.label} עבר`,
    });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'he'));
}
