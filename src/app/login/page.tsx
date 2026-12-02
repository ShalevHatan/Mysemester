import { Suspense } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { loginErrorMessage } from '@/lib/auth/messages';
import { publicEnv } from '@/lib/env';
import { signInWithGoogle } from './actions';
import { PasswordForm } from './password-form';

// searchParams is request-time data, so it is read inside a Suspense boundary.
async function LoginError({ searchParams }: { searchParams: PageProps<'/login'>['searchParams'] }) {
  const { error, deleted } = await searchParams;
  if (deleted === '1') {
    return (
      <p role="status" className="text-sm">
        החשבון וכל הנתונים שבו נמחקו.
      </p>
    );
  }
  const message = loginErrorMessage(typeof error === 'string' ? error : null);
  return message ? (
    <p role="alert" className="text-sm font-medium text-danger">
      {message}
    </p>
  ) : null;
}

// Each point enters a beat after the one before it; its dot follows the line (classes are
// written out in full so Tailwind finds them).
const POINTS = [
  { text: 'מטלות ובחנים מגיעים לבד מה־Moodle.', line: '[--enter-delay:150ms]', dot: '[--enter-delay:210ms]' },
  { text: 'שיעורים ומבחנים מגיעים מהידיעון.', line: '[--enter-delay:200ms]', dot: '[--enter-delay:260ms]' },
  { text: 'רואים מה באיחור, מה להיום ומה השבוע.', line: '[--enter-delay:250ms]', dot: '[--enter-delay:310ms]' },
] as const;

/**
 * The first screen a visitor sees: what the site does and who it is for, the Google sign-in,
 * and the demo for anyone who only wants a look. On the site's canvas, in one reading card.
 */
export default function LoginPage(props: PageProps<'/login'>) {
  return (
    <div className="app-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <main id="main" tabIndex={-1} className="material welcome-enter flex w-full max-w-md flex-col gap-6 p-7 max-sm:p-5">
        <div className="home-enter flex flex-col gap-2 [--enter-delay:90ms]">
          <h1 className="text-page">הסמסטר שלי</h1>
          <p className="text-card">כל מה שצריך לעשות השבוע בלימודים, במקום אחד.</p>
        </div>
        <ul className="flex flex-col gap-2">
          {POINTS.map((point) => (
            <li key={point.text} className={`home-enter flex items-start gap-3 ${point.line}`}>
              <span aria-hidden="true" className={`welcome-dot mt-2 inline-block size-2 shrink-0 rounded-full bg-accent ${point.dot}`} />
              <span>{point.text}</span>
            </li>
          ))}
        </ul>
        <Suspense fallback={null}>
          <LoginError searchParams={props.searchParams} />
        </Suspense>
        <div className="home-enter flex flex-col gap-3 [--enter-delay:320ms]">
          <form action={signInWithGoogle}>
            <button type="submit" className={buttonClasses('primary', 'lift w-full')}>
              כניסה עם Google
              <span aria-hidden="true" className="nudge">
                ←
              </span>
            </button>
          </form>
          <a href="/demo" className={buttonClasses('secondary', 'lift w-full text-center')}>
            לנסות בלי להתחבר: חשבון הדגמה
          </a>
        </div>
        <p className="home-enter text-sm text-text-muted [--enter-delay:380ms]">
          מיועד לסטודנטים במכללת בראודה. מומלץ להתחבר עם חשבון Google אישי.{' '}
          <a href="/privacy" className="font-medium text-accent underline underline-offset-4">
            מדיניות הפרטיות
          </a>
        </p>
        {publicEnv.enablePasswordLogin ? (
          <section className="home-enter flex flex-col gap-3 border-t border-separator pt-6 [--enter-delay:420ms]">
            <h2 className="text-sm font-medium">כניסה לבדיקות (סביבה מקומית בלבד)</h2>
            <PasswordForm />
          </section>
        ) : null}
      </main>
    </div>
  );
}
