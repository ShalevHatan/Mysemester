import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense, type ReactNode } from 'react';
import { ConnectForm } from '@/components/sources/ConnectForm';
import { PAGE_HEADING_ID } from '@/components/sources/heading-ids';
import { SourcesAnnouncement, SourcesAnnouncer } from '@/components/sources/SourcesAnnouncer';
import { buttonClasses } from '@/components/ui/Button';
import { MOODLE_EXPORT_PAGE, YEDION_PAGE } from '@/lib/sync/source-pages';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';
import { SkipWelcome } from '@/components/sources/SkipWelcome';

// Applies to the Server Actions used on this page: connecting runs a sync.
export const maxDuration = 300;

export const metadata = { title: 'מתחילים' };

type Search = Promise<{ [key: string]: string | string[] | undefined }>;

const STEPS = {
  moodle: {
    title: 'מחברים את המודל',
    brings: 'מכאן מגיעות המטלות והבחנים שלך.',
    page: MOODLE_EXPORT_PAGE,
    open: 'פתח את דף הייצוא במודל',
    lines: ['פתח את דף הייצוא במודל (הכפתור למטה).', 'בחר "כל האירועים" ולחץ "קבל כתובת לוח שנה".', 'העתק את הקישור שמופיע והדבק אותו כאן.'],
  },
  yedion: {
    title: 'מחברים את תחנת המידע',
    brings: 'מכאן מגיעים השיעורים והמבחנים שלך.',
    page: YEDION_PAGE,
    open: 'פתח את תחנת המידע',
    lines: ['פתח את תחנת המידע (הכפתור למטה).', 'פתח את היומן האישי ובחר "סנכרון ליומן Google".', 'העתק את הקישור שמופיע והדבק אותו כאן.'],
  },
} as const;

/** One step of the guide: where the link comes from, three short lines, and the field to paste it into. */
function Step({ n, kind, skip }: { n: 1 | 2; kind: 'moodle' | 'yedion'; skip: ReactNode }) {
  const step = STEPS[kind];
  return (
    <section aria-labelledby="step-title" className="material flex max-w-xl flex-col gap-5 p-5 md:p-6">
      <div className="flex flex-col gap-1">
        <p id="step-title" className="font-semibold text-accent">
          צעד {n} מתוך 2
        </p>
        <h2 className="text-card">{step.title}</h2>
        <p className="font-semibold">{step.brings}</p>
      </div>
      <ol className="flex list-decimal flex-col gap-2 ps-6 font-semibold">
        {step.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      <a href={step.page} target="_blank" rel="noopener noreferrer" className={buttonClasses('secondary', 'self-start px-5')}>
        {step.open}
        <span className="sr-only"> (בחלון חדש)</span>
      </a>
      <ConnectForm kind={kind} submitLabel="חבר והמשך" primary />
      <div className="border-t border-separator pt-3">{skip}</div>
    </section>
  );
}

const SKIP = 'inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4';

async function Guide({ searchParams }: { searchParams: Search }) {
  await connection();
  const claims = await requireUser();
  // A demo account has made-up data and never connects real sources.
  if (claims.is_anonymous === true) redirect('/');
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from('calendar_sources').select('kind');
  if (error) {
    return (
      <p role="alert" className="text-danger">
        לא הצלחנו לטעון את הדף. נסה לרענן.
      </p>
    );
  }
  const has = (kind: string) => data.some((s) => s.kind === kind);
  const asked = (await searchParams).step;

  if (!has('moodle') && asked !== '2') {
    return (
      <Step
        n={1}
        kind="moodle"
        skip={
          <Link href="/welcome?step=2" className={SKIP}>
            דלג בינתיים
          </Link>
        }
      />
    );
  }
  if (!has('yedion')) {
    return (
      <Step
        n={2}
        kind="yedion"
        skip={<SkipWelcome className={`pressable ${SKIP}`} />}
      />
    );
  }
  return (
    <section aria-labelledby="done-title" className="material flex max-w-xl flex-col gap-4 p-5 md:p-6">
      <h2 id="done-title" className="text-card">
        הכול מחובר
      </h2>
      <p className="font-semibold">{has('moodle') ? 'המודל ותחנת המידע מחוברים. הנתונים מתעדכנים לבד.' : 'תחנת המידע מחוברת. את המודל אפשר לחבר בהגדרות.'}</p>
      <Link href="/" className={buttonClasses('primary', 'self-start px-6')}>
        למסך הבית
      </Link>
    </section>
  );
}

/**
 * "מתחילים": the first sign-in guide. Two steps, one per source: where to find the private
 * calendar link (with a button that opens that page), and a field to paste it into. Connecting
 * moves on by itself; every step can be skipped.
 */
export default function WelcomePage(props: { searchParams: Search }) {
  return (
    <SourcesAnnouncer>
      <div className="flex flex-col gap-5">
        <header className="flex flex-col gap-1">
          <h1 id={PAGE_HEADING_ID} tabIndex={-1} className="text-page">
            מחברים את הסמסטר שלך
          </h1>
          <p className="font-semibold">שני צעדים קצרים, והמטלות, השיעורים והמבחנים מגיעים לבד.</p>
        </header>
        <SourcesAnnouncement />
        <Suspense
          fallback={
            <p role="status" className="text-text-muted">
              טוען…
            </p>
          }
        >
          <Guide searchParams={props.searchParams} />
        </Suspense>
      </div>
    </SourcesAnnouncer>
  );
}
