import { toMinutes } from './calendar';
import { isUuid } from './uuid';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A real calendar day: "2026-02-30" has the right shape and is still refused. */
const validDate = (d: string) => {
  if (!DATE.test(d)) return false;
  const [y, m, day] = d.split('-').map(Number);
  const p = new Date(Date.UTC(y, m - 1, day));
  return p.getUTCFullYear() === y && p.getUTCMonth() === m - 1 && p.getUTCDate() === day;
};

/** What study time can be planned for: a whole course, one assignment or one practice sheet. */
export const TARGET_KINDS = ['course', 'assignment', 'sheet'] as const;
export type TargetKind = (typeof TARGET_KINDS)[number];
export type Target = { kind: TargetKind; id: string };

type Result<T, K extends string> = { ok: true; value: T } | { ok: false; errors: Partial<Record<K, string>> };

/** What study time is for: studying, or catching up on a lecture. */
export const ALLOCATION_KINDS = ['study', 'lecture'] as const;
export type AllocationKind = (typeof ALLOCATION_KINDS)[number];
/** The longest detail a study time may carry. */
export const MAX_NOTE = 80;

/** The "קבע זמן למידה" form as the browser sends it (all text), and what parseAllocation makes of it. */
export type AllocationInput = { targetKind: string; targetId: string; day: string; hours: string; minutes: string; start: string; kind?: string; note?: string };
export type Allocation = { target: Target; day: string; durationMinutes: number; startTime: string | null; kind: AllocationKind; note: string | null };
type AllocationField = 'target' | 'day' | 'duration' | 'start' | 'kind' | 'note';

/**
 * "קבע זמן למידה": a target, a Jerusalem day, a duration (5 minutes to 12 hours), and optionally a
 * start, what the time is for (study by default) and a short detail.
 */
export function parseAllocation(input: AllocationInput): Result<Allocation, AllocationField> {
  const errors: Partial<Record<AllocationField, string>> = {};
  const kind = TARGET_KINDS.find((k) => k === input.targetKind);
  if (!kind || !isUuid(input.targetId)) errors.target = 'בחר על מה לעבוד';
  if (!validDate(input.day)) errors.day = 'בחר יום';
  const h = Number(input.hours || 0);
  const m = Number(input.minutes || 0);
  const duration = Number.isInteger(h) && Number.isInteger(m) && h >= 0 && m >= 0 ? h * 60 + m : NaN;
  if (!(duration >= 5 && duration <= 12 * 60)) errors.duration = 'כמה זמן? לפחות 5 דקות';
  const start = input.start ? input.start : null;
  if (start !== null && !TIME.test(start)) errors.start = 'שעה לא תקינה';
  else if (start !== null && duration > 0 && toMinutes(start) + duration > 24 * 60) errors.start = 'המפגש חייב להסתיים עד חצות';
  const what = ALLOCATION_KINDS.find((k) => k === (input.kind ?? 'study'));
  if (!what) errors.kind = 'בחר מה עושים';
  const note = (input.note ?? '').trim();
  if (note.length > MAX_NOTE) errors.note = `עד ${MAX_NOTE} תווים`;
  if (Object.keys(errors).length > 0 || !kind || !what) return { ok: false, errors };
  return {
    ok: true,
    value: { target: { kind, id: input.targetId }, day: input.day, durationMinutes: duration, startTime: start, kind: what, note: note || null },
  };
}

/** The "חסום זמן אישי" form as the browser sends it, and what parseBlock makes of it. */
export type BlockInput = { title: string; date: string; start: string; end: string; repeatsWeekly: boolean; repeatUntil: string };
export type Block = { title: string; date: string; start: string; end: string; repeatsWeekly: boolean; repeatUntil: string | null };

/** "חסום זמן אישי": a title ("תפוס" by default), a day and hours, once or weekly until a date. */
export function parseBlock(input: BlockInput): Result<Block, 'title' | 'date' | 'start' | 'end' | 'repeatUntil'> {
  const errors: Partial<Record<'title' | 'date' | 'start' | 'end' | 'repeatUntil', string>> = {};
  const title = input.title.trim() || 'תפוס';
  if (title.length > 80) errors.title = 'עד 80 תווים';
  if (!validDate(input.date)) errors.date = 'בחר יום';
  if (!TIME.test(input.start)) errors.start = 'בחר שעת התחלה';
  if (!TIME.test(input.end)) errors.end = 'בחר שעת סיום';
  else if (TIME.test(input.start) && toMinutes(input.end) <= toMinutes(input.start)) errors.end = 'שעת הסיום אחרי שעת ההתחלה';
  const repeatUntil = input.repeatsWeekly ? input.repeatUntil : '';
  if (input.repeatsWeekly && (!validDate(repeatUntil) || repeatUntil < input.date)) errors.repeatUntil = 'בחר עד מתי, מהיום הראשון והלאה';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { title, date: input.date, start: input.start, end: input.end, repeatsWeekly: input.repeatsWeekly, repeatUntil: repeatUntil || null },
  };
}

/** Moving one occurrence of a weekly block. */
export function parseOccurrenceMove(input: { date: string; start: string; end: string }): Result<
  { date: string; start: string; end: string },
  'date' | 'start' | 'end'
> {
  const errors: Partial<Record<'date' | 'start' | 'end', string>> = {};
  if (!validDate(input.date)) errors.date = 'בחר יום';
  if (!TIME.test(input.start)) errors.start = 'בחר שעת התחלה';
  if (!TIME.test(input.end)) errors.end = 'בחר שעת סיום';
  else if (TIME.test(input.start) && toMinutes(input.end) <= toMinutes(input.start)) errors.end = 'שעת הסיום אחרי שעת ההתחלה';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { date: input.date, start: input.start, end: input.end } };
}
