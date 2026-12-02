import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Tag } from '@/components/ui/Tag';
import { nearestExam } from '@/domain/course-state';
import { formatDue } from '@/domain/format-due';
import { examLabel, MISSING_TAG, UpcomingExams, upcomingExams, type UpcomingExam, type UpcomingExamCourse } from './UpcomingExams';

/** Within this many days the courses table filter "מבחן בחודש הקרוב" holds the exam's course. */
const EXAM_MONTH_DAYS = 30;
/** The countdown is large only this close to the exam; further out it is card-title size. */
export const EXAM_SOON_DAYS = 7;
/** The element holding the card on the home page: the phone's one-line summary links here. */
export const NEAREST_EXAM_ID = 'nearest-exam';

export type NearestExamCardProps = {
  exams: UpcomingExam[];
  courses: UpcomingExamCourse[];
  loadFailed: boolean;
  /** The Yedion source, or null when none is connected. */
  source: { lastSuccessAt: string | null; lastErrorCode: string | null } | null;
  now: number;
};

/** "היום", "מחר" or "N ימים". */
export function daysText(days: number): string {
  if (days === 0) return 'היום';
  if (days === 1) return 'מחר';
  return `${days} ימים`;
}

/** "היום", "מחר" or "בעוד N ימים", for use inside a sentence. */
function inDaysText(days: number): string {
  return days >= 2 ? `בעוד ${days} ימים` : daysText(days);
}

type ExamLineProps = Pick<NearestExamCardProps, 'exams' | 'courses' | 'loadFailed' | 'now'>;

/** Phones: "מבחן קרוב: <course> בעוד N ימים" in one line, linking to the card below the tasks. */
export function NearestExamLine({ exams, courses, loadFailed, now }: ExamLineProps) {
  if (loadFailed) return null;
  const nearest = nearestExam(upcomingExams(exams, now), now);
  if (!nearest) return null;
  const name = courses.find((c) => c.id === nearest.exam.course_id)?.name ?? '';
  const soon = nearest.days <= EXAM_SOON_DAYS;
  return (
    <a
      href={`#${NEAREST_EXAM_ID}`}
      className="material pressable flex min-h-11 items-center px-4 py-2.5 text-sm tabular-nums"
    >
      <span>
        <span className="text-text-muted">מבחן קרוב:</span> <bdi className="font-semibold">{name}</bdi>{' '}
        <span className={`whitespace-nowrap ${soon ? 'font-semibold' : ''}`}>{inDaysText(nearest.days)}</span>
      </span>
    </a>
  );
}

/**
 * The nearest exam (its countdown large only within EXAM_SOON_DAYS), then the other upcoming
 * exams as a compact list.
 */
export function NearestExamCard({ exams, courses, loadFailed, source, now }: NearestExamCardProps) {
  if (loadFailed) {
    return (
      <Card title="המבחן הקרוב">
        <p role="alert" className="text-danger">
          לא הצלחנו לטעון את המבחנים.
        </p>
      </Card>
    );
  }

  // Same window as the list below (today through 60 days), so the two always agree.
  const list = upcomingExams(exams, now);
  const nearest = nearestExam(list, now);
  // The list keeps the Yedion freshness line, so it stays whenever the Yedion is connected.
  const showList = source !== null || list.length > (nearest ? 1 : 0);
  const names = new Map(courses.map((c) => [c.id, c.name]));

  return (
    <Card title="המבחן הקרוב">
      {nearest ? (
        <div className="flex flex-col gap-3">
          {nearest.days <= EXAM_SOON_DAYS ? (
            <p className="flex items-baseline gap-2 tabular-nums">
              {nearest.days >= 2 ? (
                <>
                  <span className="text-hero">{nearest.days}</span> <span className="text-card">ימים</span>
                </>
              ) : (
                <span className="text-hero">{daysText(nearest.days)}</span>
              )}
            </p>
          ) : (
            <p className="text-card tabular-nums">{inDaysText(nearest.days)}</p>
          )}
          <div className="flex flex-col gap-0.5">
            <p className="font-semibold">
              <bdi>{names.get(nearest.exam.course_id) ?? ''}</bdi>
              {nearest.exam.registered === false ? (
                <>
                  {' '}
                  <Tag>לא רשום</Tag>
                </>
              ) : null}
              {nearest.exam.missing_since !== null ? (
                <>
                  {' '}
                  <Tag>{MISSING_TAG}</Tag>
                </>
              ) : null}
            </p>
            <p className="text-sm tabular-nums">
              {examLabel(nearest.exam)} · {formatDue(nearest.exam.starts_at)}
            </p>
            <p className="text-sm text-text-muted">
              {nearest.exam.location ? <bdi>{nearest.exam.location}</bdi> : 'מיקום טרם נקבע'}
            </p>
          </div>
          <Link
            href={`/?filter=${nearest.days <= EXAM_MONTH_DAYS ? 'exam-month' : 'all'}#courses`}
            className="inline-flex min-h-11 items-center self-start font-medium text-accent underline underline-offset-4"
          >
            להתקדמות בתרגולים
          </Link>
        </div>
      ) : null}
      {showList ? (
        <div className={nearest ? 'border-t border-separator pt-3' : ''}>
          <UpcomingExams
            exams={exams}
            courses={courses}
            loadFailed={false}
            source={source}
            now={now}
            skipId={nearest?.exam.id}
          />
        </div>
      ) : nearest ? null : (
        <p className="text-sm">
          הידיעון לא מחובר.{' '}
          <Link href="/settings/sources" className="font-medium text-accent underline underline-offset-4">
            חבר את הידיעון
          </Link>
        </p>
      )}
    </Card>
  );
}
