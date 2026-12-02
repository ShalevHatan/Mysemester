import { Suspense } from 'react';
import { SubmitButton } from '@/components/ui/SubmitButton';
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

const POINTS = [
  'מטלות ובחנים מגיעים לבד מה־Moodle.',
  'שיעורים ומבחנים מגיעים מהידיעון.',
  'רואים מה באיחור, מה להיום ומה השבוע.',
] as const;

/**
 * The first screen a visitor sees: what the site does, who it is for, and the Google sign-in.
 * On the site's canvas, in one reading card. The demo has its own address (/demo) and is not
 * offered here.
 */
export default function LoginPage(props: PageProps<'/login'>) {
  return (
    <div className="app-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <main id="main" tabIndex={-1} className="material welcome-enter flex w-full max-w-md flex-col gap-6 p-7 max-sm:p-5">
        <div className="flex flex-col gap-2">
          <h1 className="text-page">הסמסטר שלי</h1>
          <p className="text-card">כל מה שצריך לעשות השבוע בלימודים, במקום אחד.</p>
        </div>
        <ul className="flex flex-col gap-2">
          {POINTS.map((point) => (
            <li key={point} className="flex items-start gap-3">
              <span aria-hidden="true" className="mt-2 inline-block size-2 shrink-0 rounded-full bg-accent" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
        <Suspense fallback={null}>
          <LoginError searchParams={props.searchParams} />
        </Suspense>
        <form action={signInWithGoogle}>
          <SubmitButton pendingLabel="מתחבר ל־Google…" className="w-full">
            כניסה עם Google
          </SubmitButton>
        </form>
        <p className="text-sm text-text-muted">
          מיועד לסטודנטים במכללת בראודה. מומלץ להתחבר עם חשבון Google אישי.{' '}
          <a href="/privacy" className="font-medium text-accent underline underline-offset-4">
            מדיניות הפרטיות
          </a>
        </p>
        {publicEnv.enablePasswordLogin ? (
          <section className="flex flex-col gap-3 border-t border-separator pt-6">
            <h2 className="text-sm font-medium">כניסה לבדיקות (סביבה מקומית בלבד)</h2>
            <PasswordForm />
          </section>
        ) : null}
      </main>
    </div>
  );
}
