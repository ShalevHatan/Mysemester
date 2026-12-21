import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TurnstileField } from '@/components/demo/TurnstileField';
import { FreshDocument } from '@/components/shell/DocumentBoundary';
import { SubmitButton } from '@/components/ui/SubmitButton';
import { publicEnv } from '@/lib/env';
import { startDemo } from './actions';

export const metadata: Metadata = { title: 'חשבון הדגמה' };

/** Why the demo did not open, from `?error=`; nothing when there is no error. */
async function DemoError({ searchParams }: { searchParams: PageProps<'/demo'>['searchParams'] }) {
  const { error } = await searchParams;
  return error ? (
    <p role="alert" className="text-sm font-medium text-danger">
      {error === 'captcha'
        ? 'לא הצלחנו לוודא שאינך רובוט. המתן שהבדיקה תסתיים ונסה שוב.'
        : error === 'full'
          ? 'ההדגמה מלאה כרגע: יש מקום ל־5 מבקרים בכל פעם. נסה שוב בעוד שעה־שעתיים.'
          : 'לא הצלחנו לפתוח את ההדגמה. נסה שוב בעוד רגע.'}
    </p>
  ) : null;
}

/** For interviewers: a private copy of made-up data, no sign-in needed (design §9). */
export default function DemoPage(props: PageProps<'/demo'>) {
  return (
    <div className="app-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <FreshDocument />
      <main id="main" tabIndex={-1} className="material welcome-enter flex w-full max-w-md flex-col gap-5 p-7 max-sm:p-5">
      <h1 className="text-page">חשבון הדגמה</h1>
      <p>
        כאן אפשר לנסות את ״הסמסטר שלי״ עם סמסטר בדוי: מטלות לשבוע, מבחן קרוב, דפי תרגול ויומן. כל מבקר מקבל עותק פרטי, והוא נמחק אחרי שעתיים.
      </p>
      <p className="text-sm text-text-muted">בחשבון הדגמה אין חיבור למודל או לידיעון ואין התראות.</p>
      <Suspense fallback={null}>
        <DemoError searchParams={props.searchParams} />
      </Suspense>
      <form action={startDemo} className="flex flex-col gap-3">
        {publicEnv.turnstileSiteKey ? <TurnstileField siteKey={publicEnv.turnstileSiteKey} /> : null}
        <SubmitButton pendingLabel="פותח את חשבון ההדגמה…" className="w-full">
          כניסה לחשבון הדגמה
        </SubmitButton>
      </form>
      <Link href="/login" className="self-start text-sm font-medium text-accent underline underline-offset-4">
        כניסה עם חשבון אמיתי
      </Link>
      </main>
    </div>
  );
}
