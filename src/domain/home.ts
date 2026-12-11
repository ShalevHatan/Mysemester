import { homeGroups, type HomeItem } from './assignment-status';
import { nextDays } from './calendar';
import { calendarWeek, studyTargets, type CalendarInput, type CalendarWeek, type StudyTarget } from './calendar-view';
import { courseSummaries, type CourseSummary, type SummaryInput } from './course-summary';
import { jerusalemDay, weekStart } from './jerusalem-day';
import type { SourceHealth } from './source-health';
import { currentTermLabel, type TermLike } from './term';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Done items stay listed under "הושלמו" from the start of this week (by due date or by when they
 * were marked), so the count is about this week and not the whole semester. Sunday 00:00 UTC less
 * 3 hours is at or before Sunday 00:00 in Jerusalem in both summer and winter time.
 */
export function homeDoneSince(now: number): string {
  const sunday = weekStart(jerusalemDay(new Date(now)));
  return new Date(Date.parse(`${sunday}T00:00:00Z`) - 3 * HOUR_MS).toISOString();
}

/** Exams are read from a day before now (slack for the Jerusalem day), with no end. */
export function homeExamsFrom(now: number): string {
  return new Date(now - DAY_MS).toISOString();
}

/** Everything the home is made of. Each part that can fail to load on its own says so. */
export type HomeInput = {
  /** A demo account (an anonymous sign-in). */
  isDemo: boolean;
  /** The first sign-in guide: not been through yet, seen or skipped, or unknown (the profile was not read). */
  welcome: 'pending' | 'seen' | 'unknown';
  moodle: { failed: boolean; source: SourceHealth | null };
  yedion: { failed: boolean; connected: boolean };
  courses: { failed: boolean; rows: SummaryInput['courses'] };
  /** Open items, and the ones done since `homeDoneSince`. */
  items: { failed: boolean; rows: HomeItem[] };
  sheets: SummaryInput['sheets'];
  /** From `homeExamsFrom` on. */
  exams: SummaryInput['exams'];
  terms: TermLike[];
  /** The next seven days from today, for "על מה אני עובד בשבוע הקרוב". */
  plan: { failed: boolean; input: CalendarInput };
};

export type HomeHeader = {
  termLabel: string | null;
  /** "+ זמן לימוד" and "+ משימה / מטלה"; null when the courses failed to load. */
  quickAdd: { courses: { id: string; name: string }[]; targets: StudyTarget[] } | null;
};

export type HomeView =
  /** A first sign-in with nothing connected: go to the guide (/welcome). */
  | { mode: 'guide' }
  /** No source and nothing synced: the first steps instead of empty cards. */
  | { mode: 'first-steps'; today: string; header: HomeHeader }
  | {
      mode: 'ready';
      /** The Jerusalem day of `now`. */
      today: string;
      header: HomeHeader;
      tasks: {
        items: HomeItem[];
        courses: SummaryInput['courses'];
        /** The Moodle source, or null when none is connected. */
        source: Pick<SourceHealth, 'lastSuccessAt' | 'stale' | 'accessLost'> | null;
        connectedAt: string | null;
        /** A demo account: it cannot connect a source, so it is not invited to. */
        demo: boolean;
        /** A query failed: say so instead of showing an empty card. */
        loadFailed: boolean;
      };
      /** This week's plan, or null when it failed to load. */
      week: CalendarWeek | null;
      planFailed: boolean;
      /** Items due before Moodle was connected (the note beside the tasks). */
      preConnectionCount: number;
      /** One summary per course; empty when the courses failed to load. */
      courses: CourseSummary[];
    };

/**
 * The home screen ("השבוע שלי") from what was read: which screen the student gets, and
 * everything the full home shows. Pure: the same input and instant give the same view.
 */
export function homeView(input: HomeInput, now: number): HomeView {
  const today = jerusalemDay(new Date(now));
  const itemsFailed = input.moodle.failed || input.courses.failed || input.items.failed;

  // With the plan unread, study time can still be planned for the courses alone.
  const targets = studyTargets(input.plan.failed ? { courses: input.plan.input.courses, assignments: [] } : input.plan.input, today);
  const header: HomeHeader = {
    termLabel: currentTermLabel(input.terms, now),
    quickAdd: input.courses.failed ? null : { courses: input.courses.rows.map((c) => ({ id: c.id, name: c.name })), targets },
  };

  const nothingYet =
    !itemsFailed && !input.yedion.failed && input.moodle.source === null && !input.yedion.connected && input.items.rows.length === 0;
  if (nothingYet) {
    // Never a demo account, never when the profile was not read (the guide is a help, not a gate).
    if (!input.isDemo && input.welcome === 'pending') return { mode: 'guide' };
    return { mode: 'first-steps', today, header };
  }

  const moodle = input.moodle.source;
  return {
    mode: 'ready',
    today,
    header,
    tasks: {
      items: input.items.rows,
      courses: input.courses.rows,
      // Only what the home shows goes to the browser.
      source: moodle ? { lastSuccessAt: moodle.lastSuccessAt, stale: moodle.stale, accessLost: moodle.accessLost } : null,
      connectedAt: moodle?.connectedAt ?? null,
      demo: input.isDemo,
      loadFailed: itemsFailed,
    },
    week: input.plan.failed ? null : calendarWeek(input.plan.input, nextDays(today), today),
    planFailed: input.plan.failed,
    preConnectionCount: itemsFailed ? 0 : homeGroups(input.items.rows, now).preConnection.length,
    courses: input.courses.failed
      ? []
      : courseSummaries({ courses: input.courses.rows, items: input.items.rows, sheets: input.sheets, exams: input.exams }, now),
  };
}
