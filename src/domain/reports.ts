import { isDone, isOverdue, type HomeItem } from './assignment-status';
import { examLabel } from './course-summary';
import { daysBetween, jerusalemDay } from './jerusalem-day';
import { practiceLog } from './practice-log';

export type ReportInput = {
  course: { id: string; name: string; code: string | null };
  items: (HomeItem & { course_id: string })[];
  sheets: { id: string; label: string; topic?: string | null; done_at: string | null }[];
  exams: { kind: string; moed: number | null; starts_at: string }[];
  allocations: { duration_minutes: number }[];
};

export type CourseReport = {
  courseId: string;
  name: string;
  code: string | null;
  byStatus: { not_started: number; in_progress: number; done: number; not_relevant: number };
  overdueOpen: { id: string; title: string; dueAt: string; dueHasTime?: boolean }[];
  /** Practice sheets the student recorded as done. */
  sheetsDone: number;
  /** Which ones: name and topic, newest first. */
  practice: { label: string; topic: string | null }[];
  plannedMinutes: number;
  nextDeadline: { title: string; dueAt: string; dueHasTime?: boolean } | null;
  nextExam: { label: string; startsAt: string; days: number } | null;
  /** "4 תרגולים שנעשו, 5 ימים למועד א׳". */
  examLine: string;
};

/** "טרם נרשמו תרגולים", "תרגול אחד שנעשה", "4 תרגולים שנעשו". */
export function practiceText(done: number): string {
  return done === 0 ? 'טרם נרשמו תרגולים' : done === 1 ? 'תרגול אחד שנעשה' : `${done} תרגולים שנעשו`;
}

/** The exam-readiness line: the practice done and calendar days until the next exam (Jerusalem). */
export function examLineText(done: number, exam: { label: string; days: number } | null): string {
  const sheets = practiceText(done);
  if (!exam) return `${sheets}, אין מועד מבחן קרוב ידוע`;
  if (exam.days === 0) return `${sheets}, ${exam.label} היום`;
  return `${sheets}, ${exam.days === 1 ? 'יום אחד' : `${exam.days} ימים`} ל${exam.label}`;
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
  const practice = practiceLog(input.sheets).map((s) => ({ label: s.label, topic: s.topic ?? null }));
  const sheetsDone = practice.length;
  return {
    courseId: input.course.id,
    name: input.course.name,
    code: input.course.code,
    byStatus,
    overdueOpen: items.filter((i) => isOverdue(i, now)).map((i) => ({ id: i.id, title: i.title, dueAt: i.due_at, dueHasTime: i.due_has_time })),
    sheetsDone,
    practice,
    plannedMinutes: input.allocations.reduce((s, a) => s + a.duration_minutes, 0),
    nextDeadline: next ? { title: next.title, dueAt: next.due_at, dueHasTime: next.due_has_time } : null,
    nextExam,
    examLine: examLineText(sheetsDone, nextExam),
  };
}

export type TermTotals = { sheetsDone: number; overdueOpen: number; openItems: number; plannedMinutes: number; practice: string };

/** The semester summary: the practice done is summed over the courses. */
export function termTotals(reports: CourseReport[]): TermTotals {
  const sheetsDone = reports.reduce((s, r) => s + r.sheetsDone, 0);
  return {
    sheetsDone,
    overdueOpen: reports.reduce((s, r) => s + r.overdueOpen.length, 0),
    openItems: reports.reduce((s, r) => s + r.byStatus.not_started + r.byStatus.in_progress, 0),
    plannedMinutes: reports.reduce((s, r) => s + r.plannedMinutes, 0),
    practice: practiceText(sheetsDone),
  };
}
