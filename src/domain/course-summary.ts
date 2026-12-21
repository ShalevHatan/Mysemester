import type { HomeItem } from './assignment-status';
import { courseState, isOpenSubmission, nextDue, type CourseState } from './course-state';
import { daysBetween, jerusalemDay } from './jerusalem-day';
import { normalizeCourseName } from './course-name';
import { practiceLog } from './practice-log';

/** The rows the courses table is built from. */
export type SummaryInput = {
  courses: { id: string; name: string; code: string | null; color: string; moodle_url: string | null }[];
  items: (HomeItem & { course_id: string })[];
  sheets: { id: string; course_id: string; label: string; topic?: string | null; done_at: string | null }[];
  exams: { id: string; course_id: string; kind: string; moed: number | null; starts_at: string; location: string | null }[];
};

/** One row of the courses table. */
export type CourseSummary = {
  id: string;
  name: string;
  code: string | null;
  color: string;
  moodleUrl: string | null;
  state: CourseState;
  next: { id: string; title: string; dueAt: string; dueHasTime?: boolean; overdue: boolean } | null;
  openCount: number;
  /** How many practice sheets were done, and the last one. */
  practiceCount: number;
  lastPractice: { label: string; topic: string | null; doneAt: string } | null;
  /** The practice log: everything done in the course, newest first. */
  practice: { id: string; label: string; topic: string | null; doneAt: string }[];
  /** The next exam from today on, with whole Jerusalem days until it (0 = today). */
  exam: { id: string; label: string; startsAt: string; location: string | null; days: number } | null;
  examThisMonth: boolean;
};

/** Exam kinds in Hebrew. Use examLabel: it also names a midterm's second sitting. */
export const EXAM_LABEL: Record<string, string> = { midterm: 'בוחן אמצע', moed_a: 'מועד א׳', moed_b: 'מועד ב׳', other: 'מבחן' };

/** "מועד א׳", or "בוחן אמצע — מועד ב׳" for a midterm's second sitting. */
export function examLabel(e: { kind: string; moed: number | null }): string {
  const base = EXAM_LABEL[e.kind] ?? 'מבחן';
  return e.kind === 'midterm' && e.moed === 2 ? `${base} — מועד ב׳` : base;
}

/** "היום", "מחר", "בעוד 5 ימים". */
export function daysUntilText(days: number): string {
  if (days === 0) return 'היום';
  if (days === 1) return 'מחר';
  return `בעוד ${days} ימים`;
}

/** Within this many days an exam counts as "מבחן בחודש הקרוב". */
export const EXAM_MONTH_DAYS = 30;

/** One row per course: state, next due item, open items, the practice done, and the next exam. */
export function courseSummaries(input: SummaryInput, now: number): CourseSummary[] {
  const today = jerusalemDay(new Date(now));
  return input.courses.map((c) => {
    const items = input.items.filter((i) => i.course_id === c.id);
    const log = practiceLog(input.sheets.filter((s) => s.course_id === c.id));
    const next = nextDue(items);
    const open = items.filter(isOpenSubmission);
    const upcoming = input.exams
      .filter((e) => e.course_id === c.id && jerusalemDay(e.starts_at) >= today)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
    const examDays = upcoming ? daysBetween(today, jerusalemDay(upcoming.starts_at)) : null;
    return {
      id: c.id,
      name: c.name,
      code: c.code,
      color: c.color,
      moodleUrl: c.moodle_url,
      state: courseState({ items, now }),
      next: next ? { id: next.id, title: next.title, dueAt: next.due_at, dueHasTime: next.due_has_time, overdue: Date.parse(next.due_at) < now } : null,
      openCount: open.length,
      practiceCount: log.length,
      lastPractice: log[0] ? { label: log[0].label, topic: log[0].topic ?? null, doneAt: log[0].done_at } : null,
      practice: log.map((s) => ({ id: s.id, label: s.label, topic: s.topic ?? null, doneAt: s.done_at })),
      exam: upcoming
        ? { id: upcoming.id, label: examLabel(upcoming), startsAt: upcoming.starts_at, location: upcoming.location, days: examDays! }
        : null,
      examThisMonth: examDays !== null && examDays <= EXAM_MONTH_DAYS,
    };
  });
}

/** The column the courses table is sorted by, and the direction. */
export type SortKey = 'name' | 'state' | 'next' | 'open' | 'sheets' | 'exam';
export type SortDir = 'ascending' | 'descending';

const STATE_RANK: Record<CourseState, number> = { 'דורש תשומת לב': 0, בקצב: 1 };
const LAST = Number.POSITIVE_INFINITY;

/** Sorts a copy; empty values (no next item, no exam, no practice) always go last. */
export function sortSummaries(rows: CourseSummary[], key: SortKey, dir: SortDir): CourseSummary[] {
  const value = (r: CourseSummary): number | string => {
    switch (key) {
      case 'name':
        return r.name;
      case 'state':
        return STATE_RANK[r.state];
      case 'next':
        return r.next ? Date.parse(r.next.dueAt) : LAST;
      case 'open':
        return r.openCount;
      case 'sheets':
        return r.lastPractice ? Date.parse(r.lastPractice.doneAt) : LAST;
      case 'exam':
        return r.exam ? r.exam.days : LAST;
    }
  };
  const sign = dir === 'ascending' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === LAST && vb !== LAST) return 1;
    if (vb === LAST && va !== LAST) return -1;
    const cmp = typeof va === 'string' && typeof vb === 'string' ? va.localeCompare(vb, 'he') : (va as number) - (vb as number);
    return cmp !== 0 ? sign * cmp : a.name.localeCompare(b.name, 'he');
  });
}

/** Live search over name and code, forgiving punctuation and spacing. */
export function searchSummaries(rows: CourseSummary[], query: string): CourseSummary[] {
  const q = normalizeCourseName(query.trim());
  if (!q) return rows;
  return rows.filter((r) => normalizeCourseName(r.name).includes(q) || (r.code ?? '').includes(query.trim()));
}
