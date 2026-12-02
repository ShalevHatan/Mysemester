import { Suspense } from 'react';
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
    <p role="alert" className="text-sm text-red-700">
      {message}
    </p>
  ) : null;
}

export default function LoginPage(props: PageProps<'/login'>) {
  return (
    <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-sm flex-col gap-6 px-4 py-16">
      <h1 className="text-2xl font-semibold">הסמסטר שלי</h1>
      <Suspense fallback={null}>
        <LoginError searchParams={props.searchParams} />
      </Suspense>
      <form action={signInWithGoogle}>
        <button
          type="submit"
          className="pressable min-h-11 w-full rounded-md border border-neutral-900 px-4 font-medium"
        >
          כניסה עם Google
        </button>
      </form>
      <a href="/demo" className="text-sm font-medium text-accent underline underline-offset-4">
        לנסות בלי להתחבר: חשבון הדגמה
      </a>
      <p className="text-sm text-text-muted">
        מומלץ להתחבר עם חשבון Google אישי.{' '}
        <a href="/privacy" className="font-medium text-accent underline underline-offset-4">
          מדיניות הפרטיות
        </a>
      </p>
      {publicEnv.enablePasswordLogin ? (
        <section className="flex flex-col gap-3 border-t border-neutral-300 pt-6">
          <h2 className="text-sm font-medium">כניסה לבדיקות (סביבה מקומית בלבד)</h2>
          <PasswordForm />
        </section>
      ) : null}
    </main>
  );
}
