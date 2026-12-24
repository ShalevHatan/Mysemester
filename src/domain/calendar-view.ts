import { addDays, allocationSlot, dailyPlannedLoad, expandBlocks, freeSlots, hhmm, toMinutes, type BlockRow, type ExceptionRow, type LocalSlot } from './calendar';
import { weekStart } from './jerusalem-day';
import { toLocalFields } from './manual-item';

/** What a calendar event is: a class session, an exam, busy time, study time or a due date. */
export type CalendarEventKind = 'session' | 'exam' | 'block' | 'study' | 'due';

/** One thing drawn on the calendar, in Jerusalem wall-clock time. */
export type CalendarEvent = LocalSlot & {
  id: string;
  kind: CalendarEventKind;
  title: string;
  /** Kind and source in words ("הרצאה · ידיעון", "זמן למידה", "זמן תפוס"). */
  meta: string;
  color: string | null;
  /** Busy blocks: the series and the occurrence (for "הזז" / "בטל מופע"). */
  blockId?: string;
  originalDate?: string;
  repeats?: boolean;
  moved?: boolean;
  /** Study time: the allocation, its course's name and what is studied, apart (the home week card). */
  allocationId?: string;
  course?: string | null;
  task?: string;
  /** Study time: the topic as the student typed it (for editing). */
  note?: string | null;
  /** Study time: what the student marked once it started, and where missed time is made up. */
  outcome?: StudyOutcome;
  makeup?: Makeup | null;
  /** Due markers: the item is already done or not relevant. */
  done?: boolean;
  /** Due markers: the item is due on the day, with no hour (start and end are then "00:00"). */
  allDay?: boolean;
  /**
   * Class sessions: the meeting as the Yedion has it (its day and start), which is how a removal
   * or a move names it and its weekly series. A meeting the student moved is `moved`.
   */
  session?: { courseId: string; sessionType: string; date: string; start: string };
};

/** What the student marked on study time that has started: "למדתי", "לא הספקתי", or nothing yet. */
export type StudyOutcome = 'done' | 'missed' | null;
/** The make-up of missed study time: its own day and hour, as they are now. */
export type Makeup = { day: string; start: string | null };
const OUTCOME_WORD = { done: 'למדתי', missed: 'לא הספקתי' } as const;

/** Study time planned for a day with no hour: listed under the day, not drawn on the grid. */
export type UntimedStudy = {
  id: string;
  day: string;
  title: string;
  minutes: number;
  color: string | null;
  course: string | null;
  task: string;
  note: string | null;
  outcome: StudyOutcome;
  makeup: Makeup | null;
};

/** The rows the calendar is built from, as read from the database. */
export type CalendarInput = {
  courses: { id: string; name: string; color: string }[];
  sessions: { id: string; course_id: string; starts_at: string; ends_at: string; session_type: string; room: string | null; cancelled: boolean }[];
  exams: { id: string; course_id: string; kind: string; moed: number | null; starts_at: string; ends_at: string | null; location: string | null }[];
  blocks: BlockRow[];
  exceptions: ExceptionRow[];
  allocations: {
    id: string;
    day: string;
    duration_minutes: number;
    start_time: string | null;
    course_id: string | null;
    assignment_id: string | null;
    practice_sheet_id: string | null;
    /** 'study' (default) or 'lecture': a lecture to catch up on. */
    kind?: string;
    note?: string | null;
    /** 'done', 'missed', or empty: not marked. */
    outcome?: string | null;
  }[];
  /** Every make-up of the student, read whole: a make-up may lie outside the days shown. */
  makeups?: { makeup_of: string | null; day: string; start_time: string | null }[];
  assignments: { id: string; course_id: string; title: string; kind: string; due_at: string; due_has_time?: boolean; status: string; removed_at: string | null }[];
  sheets: { id: string; course_id: string; label: string; done_at: string | null }[];
  /** Class sessions the student removed from the calendar. */
  sessionHides?: SessionHide[];
};

/**
 * A removal of Yedion class sessions: the meetings of a course and type that start at this
 * Jerusalem weekday (0 = Sunday) and time; all of them, or only the one on `on_date`.
 * With a new place (`new_*`, one meeting only) the rule moves that meeting instead of removing it.
 */
export type SessionHide = {
  id: string;
  course_id: string;
  session_type: string;
  weekday: number;
  start_time: string;
  on_date: string | null;
  new_date?: string | null;
  new_start_time?: string | null;
  new_end_time?: string | null;
};

/** A removed session (or series) as the "הוסרו מהיומן" list shows it. */
export type HiddenSession = { id: string; label: string; color: string | null };

/** A stretch of days ready to draw, and what falls on them. */
export type CalendarWeek = {
  days: string[];
  events: CalendarEvent[];
  untimed: UntimedStudy[];
  /** Minutes of study planned per day (timed and untimed), see dailyPlannedLoad. */
  totals: Record<string, number>;
};

const SESSION_TYPE: Record<string, string> = { lecture: 'הרצאה', tutorial: 'תרגול', unknown: 'שיעור' };
const EXAM_KIND: Record<string, string> = { midterm: 'בוחן אמצע', moed_a: 'מועד א׳', moed_b: 'מועד ב׳', other: 'מבחן' };

/** An instant as its Jerusalem date and time. */
const local = (iso: string) => toLocalFields(iso);
/** 0 (Sunday) to 6. Read at noon UTC, so the day never slips. */
const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
const DAY_LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
/** "2026-12-01" -> "1.12". */
const dayMonth = (day: string) => `${Number(day.slice(8))}.${Number(day.slice(5, 7))}`;

/** The student's rules that name this session: its own meeting, or its whole weekly series. */
function sessionRules(session: { course_id: string; session_type: string; starts_at: string }, hides: SessionHide[]): SessionHide[] {
  if (hides.length === 0) return [];
  const at = local(session.starts_at);
  const weekday = weekdayOf(at.date);
  return hides.filter(
    (h) =>
      h.course_id === session.course_id &&
      h.session_type === session.session_type &&
      h.weekday === weekday &&
      hhmm(h.start_time) === at.time &&
      (h.on_date === null || h.on_date === at.date),
  );
}

/** Whether the student removed this session: its own meeting, or its whole weekly series. */
export function isSessionHidden(session: { course_id: string; session_type: string; starts_at: string }, hides: SessionHide[]): boolean {
  return sessionRules(session, hides).some((h) => !h.new_date);
}

/** The removals in words ("תרגול · אלגברה · יום ג׳ 10:30 · כל המפגשים"), whole series first. */
export function hiddenSessions(input: Pick<CalendarInput, 'courses' | 'sessionHides'>): HiddenSession[] {
  return (input.sessionHides ?? [])
    .filter((h) => !h.new_date)
    .sort(
      (a, b) =>
        Number(a.on_date !== null) - Number(b.on_date !== null) ||
        (a.on_date ?? '').localeCompare(b.on_date ?? '') ||
        a.weekday - b.weekday ||
        a.start_time.localeCompare(b.start_time),
    )
    .map((h) => {
      const course = input.courses.find((c) => c.id === h.course_id);
      const when = `יום ${DAY_LETTERS[h.weekday]} ${hhmm(h.start_time)}`;
      const scope = h.on_date ? `המפגש של ${dayMonth(h.on_date)}` : 'כל המפגשים';
      return {
        id: h.id,
        label: [SESSION_TYPE[h.session_type] ?? 'שיעור', course?.name ?? 'קורס', when, scope].join(' · '),
        color: course?.color ?? null,
      };
    });
}

/** The label of an allocation's target, its course and own name apart, and whether that target is done. */
export function allocationTarget(a: CalendarInput['allocations'][number], input: CalendarInput) {
  const course = (id: string | null | undefined) => input.courses.find((c) => c.id === id);
  if (a.assignment_id) {
    const item = input.assignments.find((x) => x.id === a.assignment_id);
    const c = course(item?.course_id);
    return { title: item ? [item.title, c?.name].filter(Boolean).join(' · ') : 'מטלה', course: c?.name ?? null, name: item?.title ?? 'מטלה', color: c?.color ?? null, done: item ? item.status === 'done' || item.status === 'not_relevant' : false };
  }
  if (a.practice_sheet_id) {
    const sheet = input.sheets.find((x) => x.id === a.practice_sheet_id);
    const c = course(sheet?.course_id);
    return { title: sheet ? `${sheet.label} · ${c?.name ?? ''}`.trim() : 'דף תרגול', course: c?.name ?? null, name: sheet?.label ?? 'דף תרגול', color: c?.color ?? null, done: sheet ? sheet.done_at !== null : false };
  }
  const c = course(a.course_id);
  return { title: c?.name ?? 'קורס', course: c?.name ?? null, name: null, color: c?.color ?? null, done: false };
}

/**
 * Everything on the week's calendar, in Jerusalem local time: class sessions and exams from the
 * Yedion, busy blocks (with their exceptions), study time, and due markers (a point, not a block).
 */
export function calendarWeek(input: CalendarInput, days: string[], today: string): CalendarWeek {
  const from = days[0];
  const to = days[days.length - 1];
  const inRange = (d: string) => d >= from && d <= to;
  const courseOf = (id: string) => input.courses.find((c) => c.id === id);
  const events: CalendarEvent[] = [];

  const hides = input.sessionHides ?? [];
  for (const s of input.sessions) {
    if (s.cancelled) continue;
    const rules = sessionRules(s, hides);
    if (rules.some((h) => !h.new_date)) continue;
    const a = local(s.starts_at);
    const b = local(s.ends_at);
    // A meeting the student moved shows where they put it.
    const to = rules[0];
    const slot =
      to?.new_date && to.new_start_time && to.new_end_time
        ? { date: to.new_date, start: hhmm(to.new_start_time), end: hhmm(to.new_end_time) }
        : { date: a.date, start: a.time, end: b.date === a.date ? b.time : '24:00' };
    if (!inRange(slot.date)) continue;
    const c = courseOf(s.course_id);
    events.push({
      id: `s:${s.id}`,
      kind: 'session',
      ...slot,
      title: c?.name ?? 'שיעור',
      meta: [SESSION_TYPE[s.session_type] ?? 'שיעור', s.room, 'ידיעון', to ? 'הוזז' : null].filter(Boolean).join(' · '),
      color: c?.color ?? null,
      session: { courseId: s.course_id, sessionType: s.session_type, date: a.date, start: a.time },
      ...(to ? { moved: true } : {}),
    });
  }

  for (const e of input.exams) {
    const a = local(e.starts_at);
    if (!inRange(a.date)) continue;
    const end = e.ends_at ? local(e.ends_at) : null;
    const c = courseOf(e.course_id);
    events.push({
      id: `e:${e.id}`,
      kind: 'exam',
      date: a.date,
      start: a.time,
      end: end && end.date === a.date && end.time > a.time ? end.time : a.time,
      title: `${EXAM_KIND[e.kind] ?? 'מבחן'}: ${c?.name ?? ''}`.trim(),
      meta: ['מבחן', e.location, 'ידיעון'].filter(Boolean).join(' · '),
      color: c?.color ?? null,
    });
  }

  for (const o of expandBlocks(input.blocks, input.exceptions, from, to)) {
    events.push({
      id: `b:${o.blockId}:${o.originalDate}`,
      kind: 'block',
      date: o.date,
      start: o.start,
      end: o.end,
      title: o.title,
      meta: o.repeats ? (o.moved ? 'זמן תפוס · מופע שהוזז' : 'זמן תפוס · שבועי') : 'זמן תפוס',
      color: null,
      blockId: o.blockId,
      originalDate: o.originalDate,
      repeats: o.repeats,
      moved: o.moved,
    });
  }

  const makeupOf = new Map((input.makeups ?? []).map((m) => [m.makeup_of, { day: m.day, start: m.start_time ? hhmm(m.start_time) : null }]));
  const untimed: UntimedStudy[] = [];
  const loads: { day: string; duration_minutes: number; done: boolean; outcome: StudyOutcome }[] = [];
  for (const a of input.allocations) {
    if (!inRange(a.day)) continue;
    const t = allocationTarget(a, input);
    const outcome: StudyOutcome = a.outcome === 'done' || a.outcome === 'missed' ? a.outcome : null;
    const makeup = makeupOf.get(a.id) ?? null;
    loads.push({ day: a.day, duration_minutes: a.duration_minutes, done: t.done, outcome });
    const lecture = a.kind === 'lecture';
    // "השלמת הרצאה · הרצאה 5 · פיזיקה", or the target with the student's detail after it.
    const title = (lecture ? ['השלמת הרצאה', a.note, t.title] : [t.title, a.note]).filter(Boolean).join(' · ');
    // The same without the course: "השלמת הרצאה · הרצאה 5", "תרגיל 3 · שאלה 2", "פרק 3".
    const task = (lecture ? ['השלמת הרצאה', a.note] : [t.name, a.note]).filter(Boolean).join(' · ') || 'למידה כללית';
    const slot = allocationSlot(a);
    if (!slot) {
      untimed.push({ id: a.id, day: a.day, title, minutes: a.duration_minutes, color: t.color, course: t.course, task, note: a.note ?? null, outcome, makeup });
      continue;
    }
    // The mark is part of the words, never color alone: a screen reader reads `meta`.
    const meta = [lecture ? 'השלמת הרצאה' : 'זמן למידה', outcome ? OUTCOME_WORD[outcome] : null].filter(Boolean).join(' · ');
    events.push({ id: `a:${a.id}`, kind: 'study', ...slot, title, meta, color: t.color, allocationId: a.id, course: t.course, task, note: a.note ?? null, outcome, makeup });
  }

  for (const item of input.assignments) {
    if (item.removed_at || item.kind === 'quiz_open') continue;
    const a = local(item.due_at);
    if (!inRange(a.date)) continue;
    const c = courseOf(item.course_id);
    // Due on the day with no hour: first in the day, and never drawn at 23:59.
    const allDay = item.due_has_time === false;
    events.push({
      id: `d:${item.id}`,
      kind: 'due',
      date: a.date,
      start: allDay ? '00:00' : a.time,
      end: allDay ? '00:00' : a.time,
      ...(allDay ? { allDay } : {}),
      title: item.title,
      meta: `${item.kind === 'quiz_close' ? 'בוחן' : item.kind === 'task' ? 'משימה' : 'הגשה'}${c ? ` · ${c.name}` : ''}`,
      color: c?.color ?? null,
      done: item.status === 'done' || item.status === 'not_relevant',
    });
  }

  events.sort((x, y) => (x.date === y.date ? x.start.localeCompare(y.start) : x.date.localeCompare(y.date)));
  const totals = Object.fromEntries(days.map((d) => [d, dailyPlannedLoad(loads, d, today)]));
  return { days, events, untimed, totals };
}

/** Timed, busy events of a day for the overlap check (due markers are points and never conflict). */
export function busyEvents(week: CalendarWeek): CalendarEvent[] {
  // Study time marked "לא הספקתי" did not happen, so it is in nothing's way.
  return week.events.filter((e) => e.kind !== 'due' && e.start < e.end && e.outcome !== 'missed');
}

/** The days a make-up is looked for in: from tomorrow through seven days ahead. */
export function makeupDays(today: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(today, i + 1));
}

/**
 * Up to three free times to make up `minutes` of missed study, in the days of `week` (see
 * freeSlots). Busy: classes as the student has them (removed ones gone, moved ones where they are),
 * exams, busy blocks and other study time. An exam with no end hour takes the rest of its day.
 */
export function makeupSuggestions(week: CalendarWeek, minutes: number): LocalSlot[] {
  const busy: LocalSlot[] = [
    ...busyEvents(week),
    ...week.events.filter((e) => e.kind === 'exam' && e.start === e.end).map((e) => ({ date: e.date, start: e.start, end: '24:00' })),
  ];
  const lastClassEnd: Record<string, string> = {};
  for (const e of week.events) {
    if (e.kind === 'session' && e.end > (lastClassEnd[e.date] ?? '')) lastClassEnd[e.date] = e.end;
  }
  return freeSlots(week.days, busy, lastClassEnd, minutes).map(({ date, start, end }) => ({ date, start, end }));
}

export { hhmm };

/** Something study time can be planned for: an open item, or a course. */
export type StudyTarget = { kind: 'course' | 'assignment' | 'sheet'; id: string; label: string };

/** What "קבע זמן למידה" offers: open items that are not past due (soonest first), then every course. */
export function studyTargets(input: Pick<CalendarInput, 'courses' | 'assignments'>, today: string): StudyTarget[] {
  const courseName = new Map(input.courses.map((c) => [c.id, c.name]));
  return [
    ...input.assignments
      .filter((a) => (a.status === 'not_started' || a.status === 'in_progress') && a.kind !== 'quiz_open' && toLocalFields(a.due_at).date >= today)
      .sort((a, b) => a.due_at.localeCompare(b.due_at))
      .map((a) => ({ kind: 'assignment' as const, id: a.id, label: `${a.title} · ${courseName.get(a.course_id) ?? ''}` })),
    ...input.courses.map((c) => ({ kind: 'course' as const, id: c.id, label: c.name })),
  ];
}

/** A session of the week card; `title` and `note` are what its edit dialog shows. */
export type PlanRow = {
  id: string;
  allocationId: string;
  start: string | null;
  end: string | null;
  minutes: number;
  task: string;
  title: string;
  note: string | null;
  continued: boolean;
  outcome: StudyOutcome;
  makeup: Makeup | null;
};
/** A course's sessions on one day of the week card, and the day itself; `minutes` is the total. */
export type PlanCourse = { name: string; color: string | null; minutes: number; rows: PlanRow[] };
/**
 * `minutes` is the day's planned total (missed time left out). Once something on the day is
 * `marked`, the card shows `learnedMinutes` (marked "למדתי") out of `shownMinutes` (every row).
 */
export type PlanDay = { day: string; minutes: number; marked: boolean; learnedMinutes: number; shownMinutes: number; courses: PlanCourse[] };

/**
 * The week's study for the home card: each day with planned time, its courses in the order of their
 * first session, and a row per session (timed first, by hour). A row that goes on with the task of
 * the one before it is marked `continued`.
 */
export function weekPlan(week: CalendarWeek): PlanDay[] {
  return week.days.flatMap((day) => {
    const rows = [
      ...week.events
        .filter((e) => e.kind === 'study' && e.date === day)
        .sort((a, b) => a.start.localeCompare(b.start))
        .map((e) => ({ id: e.id, allocationId: e.allocationId ?? e.id, start: e.start, end: e.end, minutes: toMinutes(e.end) - toMinutes(e.start), task: e.task ?? e.title, title: e.title, note: e.note ?? null, outcome: e.outcome ?? null, makeup: e.makeup ?? null, course: e.course ?? null, color: e.color })),
      ...week.untimed.filter((u) => u.day === day).map((u) => ({ id: u.id, allocationId: u.id, start: null, end: null, minutes: u.minutes, task: u.task, title: u.title, note: u.note, outcome: u.outcome, makeup: u.makeup, course: u.course, color: u.color })),
    ];
    if (rows.length === 0) return [];
    const courses = new Map<string, PlanCourse>();
    for (const { course, color, ...row } of rows) {
      const name = course ?? 'ללא קורס';
      const c = courses.get(name) ?? courses.set(name, { name, color, minutes: 0, rows: [] }).get(name)!;
      c.rows.push({ ...row, continued: c.rows.at(-1)?.task === row.task });
      if (row.outcome !== 'missed') c.minutes += row.minutes;
    }
    const sum = (of: typeof rows) => of.reduce((total, r) => total + r.minutes, 0);
    return [
      {
        day,
        minutes: week.totals[day] ?? 0,
        marked: rows.some((r) => r.outcome !== null),
        learnedMinutes: sum(rows.filter((r) => r.outcome === 'done')),
        shownMinutes: sum(rows),
        courses: [...courses.values()],
      },
    ];
  });
}

/**
 * The name of the week card's link to the calendar: the card leads to the week of its last day,
 * which is next week on every day but Sunday.
 */
export function planLinkLabel(lastDay: string, today: string): string {
  return weekStart(lastDay) === weekStart(today) ? 'לתכנון השבוע' : 'לתכנון השבוע הבא';
}
