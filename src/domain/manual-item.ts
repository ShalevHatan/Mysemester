import { zonedLocalToUtc } from '@/ical/zoned-time';
import { isUuid } from './uuid';

/** A student-added item: an assignment, a task they set for themself, or a quiz (a Moodle quiz with a closing time). */
export const MANUAL_KINDS = ['assignment', 'quiz_close', 'task'] as const;
export type ManualKind = (typeof MANUAL_KINDS)[number];

/** The "+ משימה / מטלה" form as the browser sends it (all text). */
export type ManualItemInput = { kind: string; title: string; courseId: string; date: string; time: string; topic?: string };
/** `dueHasTime` false: due on the day, with no hour (dueAt is then the end of that day). */
export type ManualItem = { kind: ManualKind; title: string; courseId: string; dueAt: string; dueHasTime: boolean; topic: string | null };
/** A Hebrew message for each field that was refused. */
export type ManualItemErrors = Partial<Record<'kind' | 'title' | 'courseId' | 'date' | 'time' | 'topic', string>>;

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
/** Where an item with no hour is stored: the end of its day, so it is overdue only once the day is over. */
export const DEFAULT_TIME = '23:59';
export const MAX_TITLE = 200;
/** The free-text topic of a manual item or a practice sheet. */
export const MAX_TOPIC = 80;

/** A typed topic, trimmed; null when blank, undefined when longer than MAX_TOPIC. */
export function cleanTopic(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return undefined;
  const topic = value.trim();
  if (topic.length > MAX_TOPIC) return undefined;
  return topic.length === 0 ? null : topic;
}

/** The date's parts, or null when it is not a real calendar day. */
function validDate(date: string): { y: number; mo: number; d: number } | null {
  const m = DATE.exec(date);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const probe = new Date(Date.UTC(y, mo - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === mo - 1 && probe.getUTCDate() === d ? { y, mo, d } : null;
}

/**
 * Checks the "הוספת מטלה" form and turns its Jerusalem date and time into a UTC instant. The
 * time is optional: left empty, the item is due on the day (stored at DEFAULT_TIME, `dueHasTime`
 * false). Errors are in the student's words, one per field.
 */
export function parseManualItem(input: ManualItemInput): { ok: true; value: ManualItem } | { ok: false; errors: ManualItemErrors } {
  const errors: ManualItemErrors = {};
  const title = (input.title ?? '').trim();
  const kind = MANUAL_KINDS.find((k) => k === input.kind);
  if (!kind) errors.kind = 'בחר סוג';
  if (title.length === 0) errors.title = 'צריך שם';
  else if (title.length > MAX_TITLE) errors.title = `עד ${MAX_TITLE} תווים`;
  if (!input.courseId) errors.courseId = 'בחר קורס';
  else if (!isUuid(input.courseId)) errors.courseId = 'בחר קורס';
  const day = input.date ? validDate(input.date) : null;
  if (!input.date) errors.date = 'בחר תאריך';
  else if (!day) errors.date = 'תאריך לא תקין';
  const dueHasTime = Boolean(input.time);
  const time = input.time || DEFAULT_TIME;
  const t = TIME.exec(time);
  if (!t) errors.time = 'שעה לא תקינה';
  const topic = cleanTopic(input.topic);
  if (topic === undefined) errors.topic = `עד ${MAX_TOPIC} תווים`;

  if (Object.keys(errors).length > 0 || !kind || !day || !t || topic === undefined) return { ok: false, errors };
  const dueAt = zonedLocalToUtc({ ...day, h: Number(t[1]), mi: Number(t[2]), s: 0 }, 'Asia/Jerusalem').toISOString();
  return { ok: true, value: { kind, title, courseId: input.courseId, dueAt, dueHasTime, topic } };
}

const localParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** A stored instant as the form's Jerusalem date and time (for editing). */
export function toLocalFields(iso: string): { date: string; time: string } {
  const p: Record<string, string> = {};
  for (const part of localParts.formatToParts(new Date(iso))) p[part.type] = part.value;
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
