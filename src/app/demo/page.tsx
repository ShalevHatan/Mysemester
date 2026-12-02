import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { buttonClasses } from '@/components/ui/Button';
import { startDemo } from './actions';

export const metadata: Metadata = { title: 'חשבון הדגמה' };

async function DemoError({ searchParams }: { searchParams: PageProps<'/demo'>['searchParams'] }) {
  const { error } = await searchParams;
  return error ? (
    <p role="alert" className="text-sm font-medium text-danger">
      לא הצלחנו לפתוח את ההדגמה. נסה שוב בעוד רגע.
    </p>
  ) : null;
}

/** For interviewers: a private copy of made-up data, no sign-in needed (design §9). */
export default function DemoPage(props: PageProps<'/demo'>) {
  return (
    <div className="app-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <main id="main" tabIndex={-1} className="material welcome-enter flex w-full max-w-md flex-col gap-5 p-7 max-sm:p-5">
      <h1 className="home-enter text-page [--enter-delay:90ms]">חשבון הדגמה</h1>
      <p className="home-enter [--enter-delay:150ms]">
        כאן אפשר לנסות את ״הסמסטר שלי״ עם סמסטר בדוי: מטלות לשבוע, מבחן קרוב, דפי תרגול ויומן. כל מבקר מקבל עותק פרטי, והוא נמחק אחרי 24 שעות.
      </p>
      <p className="home-enter text-sm text-text-muted [--enter-delay:200ms]">בחשבון הדגמה אין חיבור למודל או לידיעון ואין התראות.</p>
      <Suspense fallback={null}>
        <DemoError searchParams={props.searchParams} />
      </Suspense>
      <form action={startDemo} className="home-enter [--enter-delay:260ms]">
        <button type="submit" className={buttonClasses('primary', 'lift w-full')}>
          כניסה לחשבון הדגמה
          <span aria-hidden="true" className="nudge">
            ←
          </span>
        </button>
      </form>
      <Link href="/login" className="home-enter self-start text-sm font-medium text-accent underline underline-offset-4 [--enter-delay:320ms]">
        כניסה עם חשבון אמיתי
      </Link>
      </main>
    </div>
  );
}
