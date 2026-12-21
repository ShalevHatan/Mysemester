import type { ReactNode } from 'react';
import { MOODLE_EXPORT_PAGE, YEDION_PAGE } from '@/lib/sync/source-pages';
import { ConnectForm } from './ConnectForm';
import { CourseMatchList, type MatchOption, type PendingCourse } from './CourseMatchList';
import { SourceCard, SOURCE_HEADING_ID, SOURCE_TITLE, type SourceView } from './SourceCard';

/** A link out to the page the export link is copied from (opens in a new tab). */
function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline underline-offset-4">
      {children}
      <span className="sr-only"> (בחלון חדש)</span>
    </a>
  );
}

/** "איך מוצאים את הקישור": the steps for copying the calendar links. */
function Instructions() {
  return (
    <section aria-labelledby="how-title" className="flex flex-col gap-3">
      <h2 id="how-title" className="text-lg font-semibold">
        איך מוצאים את הקישור
      </h2>
      <ol className="list-decimal ps-6 leading-8">
        <li>
          ודא שאתה מחובר למודל: <ExternalLink href="https://moodle27.braude.ac.il/">moodle27.braude.ac.il</ExternalLink>
        </li>
        <li>
          פתח את עמוד ייצוא לוח השנה: <ExternalLink href={MOODLE_EXPORT_PAGE}>ייצוא לוח שנה במודל</ExternalLink>
        </li>
        <li>בחר ״כל האירועים״ ו״אירועים אחרונים וקרובים״</li>
        <li>לחץ ״קבל כתובת לוח שנה״, העתק את הקישור שמופיע והדבק אותו כאן</li>
      </ol>
      <p className="text-sm text-text-muted">
        אם העמוד מבקש להתחבר, התחבר למודל ופתח אותו שוב. הקישור מתחיל ב־<span dir="ltr">moodle27.braude.ac.il/calendar/export_execute.php</span>.
      </p>
    </section>
  );
}

/** A source as the page read it. `failed`: the read itself failed, so null does not mean "not connected". */
export type SourceRead = { failed: boolean; source: SourceView | null };

/**
 * The sources screen: each source's card when it is connected, or how to connect it; then the
 * courses that wait to be matched. A source that could not be read is said, never offered for
 * connecting as if it were not connected.
 */
export function SourcesList({
  moodle,
  yedion,
  matches,
}: {
  moodle: SourceRead;
  yedion: SourceRead;
  matches: { pending: PendingCourse[]; waiting: PendingCourse[]; options: MatchOption[] };
}) {
  return (
    <>
      {moodle.failed || yedion.failed ? (
        <p role="alert" className="text-danger">
          לא הצלחנו לטעון את המקורות. נסה לרענן את הדף.
        </p>
      ) : null}
      {moodle.failed ? null : moodle.source ? (
        <SourceCard kind="moodle" source={moodle.source} />
      ) : (
        <>
          <Instructions />
          <ConnectForm kind="moodle" />
        </>
      )}
      {yedion.failed ? null : yedion.source ? (
        <SourceCard kind="yedion" source={yedion.source} />
      ) : (
        <section
          aria-labelledby={SOURCE_HEADING_ID.yedion}
          className="flex flex-col gap-3 border-t border-neutral-300 pt-6"
        >
          <h2 id={SOURCE_HEADING_ID.yedion} tabIndex={-1} className="text-lg font-semibold">
            {SOURCE_TITLE.yedion}
          </h2>
          <ol className="list-decimal ps-6 leading-8">
            <li>
              ודא שאתה מחובר לתחנת המידע: <ExternalLink href={YEDION_PAGE}>תחנת המידע</ExternalLink>
            </li>
            <li>פתח את היומן האישי ובחר בסנכרון ליומן Google</li>
            <li>העתק את הקישור שמופיע והדבק אותו כאן</li>
          </ol>
          <p className="text-sm text-text-muted">
            הקישור מתחיל ב־<span dir="ltr">info.braude.ac.il/yedion/fireflyweb.aspx?prgname=PublicHours</span>. שמות התפריטים בתחנת המידע עשויים להשתנות.
          </p>
          <ConnectForm kind="yedion" />
        </section>
      )}
      {matches.pending.length + matches.waiting.length > 0 ? <CourseMatchList {...matches} /> : null}
    </>
  );
}
