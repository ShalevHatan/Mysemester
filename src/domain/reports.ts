import { isDone, isOverdue, type HomeItem } from './assignment-status';
import { examLabel } from './course-summary';
import { daysBetween, jerusalemDay } from './jerusalem-day';

export type ReportInput = {
  course: { id: string; name: string; code: string | null };
  items: (HomeItem & { course_id: string })[];
  sheets: { id: string; done_at: string | null }[];
  exams: { kind: string; moed: number | null; starts_at: string }[];
  allocations: { duration_minutes: number }[];
};

export type CourseReport = {
  courseId: string;
  name: string;
  code: string | null;
  byStatus: { not_started: number; in_progress: number; done: number; not_relevant: number };
  overdueOpen: { id: string; title: string; dueAt: string }[];
  sheetsDone: number;
  sheetsTotal: number;
  sheetsOpen: number;
  plannedMinutes: number;
  nextDeadline: { title: string; dueAt: string } | null;
  nextExam: { label: string; startsAt: string; days: number } | null;
  /** "3 דפים פתוחים, 5 ימים למועד א׳" (product spec §6). */
  examLine: string;
};

const sheetWord = (n: number) => (n === 0 ? 'אין דפים פתוחים' : n === 1 ? 'דף אחד פתוח' : `${n} דפים פתוחים`);

/** The exam-readiness line: open sheets and calendar days until the next exam (Jerusalem). */
export function examLineText(open: number, exam: { label: string; days: number } | null, total = open): string {
  const sheets = total === 0 ? 'טרם הוזנו דפי תרגול' : sheetWord(open);
  if (!exam) return `${sheets}, אין מועד מבחן קרוב ידוע`;
  if (exam.days === 0) return `${sheets}, ${exam.label} היום`;
  return `${sheets}, ${exam.days === 1 ? 'יום אחד' : `${exam.days} ימים`} ל${exam.label}`;
}

/** "סגרת 4 מתוך 10 דפים", or "טרם הוזנו דפי תרגול" (product spec §6). */
export function practiceText(done: number, total: number): string {
  return total === 0 ? 'טרם הוזנו דפי תרגול' : `${done} מתוך ${total}`;
}

/** A course's progress report: personal statuses, overdue open items, sheets, planned hours, next deadline and exam. */
export function courseReport(input: ReportInput, now: number): CourseReport {
  const today = jerusalemDay(new Date(now));
  const items = input.items.filter((i) => !i.removed_at && i.kind !== 'quiz_open');
  const byStatus = { not_started: 0, in_progress: 0, done: 0, not_relevant: 0 };
  for (const i of items) {
    const s = i.status as keyof typeof byStatus;
    if (s in byStatus) byStatus[s]++;
  }
  const open = items.filter((i) => !isDone(i) && !i.pre_connection);
  const next = open.filter((i) => Date.parse(i.due_at) >= now).sort((a, b) => a.due_at.localeCompare(b.due_at))[0];
  const exam = input.exams
    .filter((e) => jerusalemDay(e.starts_at) >= today)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const nextExam = exam ? { label: examLabel(exam), startsAt: exam.starts_at, days: daysBetween(today, jerusalemDay(exam.starts_at)) } : null;
  const sheetsDone = input.sheets.filter((s) => s.done_at !== null).length;
  const sheetsOpen = input.sheets.length - sheetsDone;
  return {
    courseId: input.course.id,
    name: input.course.name,
    code: input.course.code,
    byStatus,
    overdueOpen: items.filter((i) => isOverdue(i, now)).map((i) => ({ id: i.id, title: i.title, dueAt: i.due_at })),
    sheetsDone,
    sheetsTotal: input.sheets.length,
    sheetsOpen,
    plannedMinutes: input.allocations.reduce((s, a) => s + a.duration_minutes, 0),
    nextDeadline: next ? { title: next.title, dueAt: next.due_at } : null,
    nextExam,
    examLine: examLineText(sheetsOpen, nextExam, input.sheets.length),
  };
}

export type TermTotals = { sheetsDone: number; sheetsTotal: number; overdueOpen: number; openItems: number; plannedMinutes: number; practice: string };

/** The semester summary: the practice rate is the sum of closed sheets over the sum entered. */
export function termTotals(reports: CourseReport[]): TermTotals {
  const sheetsDone = reports.reduce((s, r) => s + r.sheetsDone, 0);
  const sheetsTotal = reports.reduce((s, r) => s + r.sheetsTotal, 0);
  return {
    sheetsDone,
    sheetsTotal,
    overdueOpen: reports.reduce((s, r) => s + r.overdueOpen.length, 0),
    openItems: reports.reduce((s, r) => s + r.byStatus.not_started + r.byStatus.in_progress, 0),
    plannedMinutes: reports.reduce((s, r) => s + r.plannedMinutes, 0),
    practice: practiceText(sheetsDone, sheetsTotal),
  };
}
