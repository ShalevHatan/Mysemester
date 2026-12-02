import { useId } from 'react';
import { Tag } from '@/components/ui/Tag';
import { formatDue } from '@/domain/format-due';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { isStale } from '@/lib/sync/freshness';

export type UpcomingExam = {
  id: string;
  course_id: string;
  kind: string;
  moed: number | null;
  starts_at: string;
  location: string | null;
  registered: boolean | null;
  missing_since: string | null;
};
export type UpcomingExamCourse = { id: string; name: string };
export type UpcomingExamsProps = {
  exams: UpcomingExam[];
  courses: UpcomingExamCourse[];
  /** The exams query failed: say so instead of hiding the section. */
  loadFailed: boolean;
  /** The Yedion source the exams come from, or null/undefined when none is connected. */
  source?: { lastSuccessAt: string | null; lastErrorCode: string | null } | null;
  /** For tests; defaults to the current time. */
  now?: number;
  /** An exam already shown above (the nearest-exam card): left out of the list. */
  skipId?: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
export const UPCOMING_DAYS = 60;
/** The text tag of an exam that was not in the latest Yedion export. */
export const MISSING_TAG = 'לא הופיע בייצוא האחרון';
const MOED_LETTER: Record<number, string> = { 1: 'א׳', 2: 'ב׳', 3: 'ג׳' };

/** "בוחן אמצע", "בוחן אמצע — מועד ב׳", "מועד א׳", "מועד ב׳" or "מבחן". */
export function examLabel({ kind, moed }: { kind: string; moed: number | null }): string {
  if (kind === 'midterm') {
    const letter = moed !== null && moed >= 2 ? MOED_LETTER[moed] : undefined;
    return letter ? `בוחן אמצע — מועד ${letter}` : 'בוחן אמצע';
  }
  if (kind === 'moed_a') return 'מועד א׳';
  if (kind === 'moed_b') return 'מועד ב׳';
  return 'מבחן';
}

/** The ISO range to query, a day wider on each side than the window upcomingExams keeps. */
export function examWindow(now: number = Date.now()): { from: string; to: string } {
  return {
    from: new Date(now - DAY_MS).toISOString(),
    to: new Date(now + (UPCOMING_DAYS + 1) * DAY_MS).toISOString(),
  };
}

/**
 * Exams from today (in Jerusalem) up to 60 days ahead, earliest first. Exams missing
 * from the latest Yedion export stay listed (they are tagged, never hidden).
 */
export function upcomingExams(exams: UpcomingExam[], now: number = Date.now()): UpcomingExam[] {
  const today = jerusalemDay(new Date(now));
  const until = now + UPCOMING_DAYS * DAY_MS;
  return exams
    .filter((e) => {
      const at = Date.parse(e.starts_at);
      return jerusalemDay(new Date(at)) >= today && at <= until;
    })
    .toSorted((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

export function UpcomingExams({ exams, courses, loadFailed, source, now, skipId }: UpcomingExamsProps) {
  // Generated: the home renders the exam card twice (phone and desktop order), one hidden.
  const titleId = useId();
  if (loadFailed) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו לטעון את המבחנים.
      </p>
    );
  }
  const all = upcomingExams(exams, now);
  const list = all.filter((e) => e.id !== skipId);
  // With a Yedion source the section stays, so its freshness is always visible.
  if (list.length === 0 && !source) return null;
  const names = new Map(courses.map((c) => [c.id, c.name]));

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-1">
      <h3 id={titleId} className="text-sm font-semibold">
        מבחנים קרובים
      </h3>
      {source ? (
        <p className="text-sm text-text-muted">
          {source.lastSuccessAt ? `עודכן לאחרונה: ${formatDue(source.lastSuccessAt)}` : 'עדיין לא סונכרן'}
          {isStale(source.lastSuccessAt, source.lastErrorCode, now, 'yedion') ? (
            <span className="font-medium text-foreground"> · המידע עשוי להיות מיושן</span>
          ) : null}
        </p>
      ) : null}
      {all.length === 0 ? <p className="text-sm text-text-muted">אין מבחנים ב־60 הימים הקרובים.</p> : null}
      {list.length > 0 ? (
        <ul className="divide-y divide-separator text-sm">
          {list.map((e) => (
            <li key={e.id} className="flex flex-col gap-0.5 py-2">
              <span className="font-medium">
                <bdi>{names.get(e.course_id) ?? ''}</bdi> · {examLabel(e)}
                {e.registered === false ? (
                  <>
                    {' '}
                    <Tag>לא רשום</Tag>
                  </>
                ) : null}
                {e.missing_since !== null ? (
                  <>
                    {' '}
                    <Tag>{MISSING_TAG}</Tag>
                  </>
                ) : null}
              </span>
              <span className="text-text-muted tabular-nums">
                {formatDue(e.starts_at)} · {e.location ? <bdi>{e.location}</bdi> : 'מיקום טרם נקבע'}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
