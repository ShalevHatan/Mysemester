import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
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
    <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-prose flex-col gap-5 px-4 py-16">
      <h1 className="text-page">חשבון הדגמה</h1>
      <p>
        כאן אפשר לנסות את ״הסמסטר שלי״ עם סמסטר בדוי: מטלות לשבוע, מבחן קרוב, דפי תרגול ויומן. כל מבקר מקבל עותק פרטי, והוא נמחק אחרי 24 שעות.
      </p>
      <p className="text-sm text-text-muted">בחשבון הדגמה אין חיבור למודל או לידיעון ואין התראות.</p>
      <Suspense fallback={null}>
        <DemoError searchParams={props.searchParams} />
      </Suspense>
      <form action={startDemo}>
        <button type="submit" className="pressable min-h-11 rounded-[10px] bg-accent px-6 font-medium text-white hover:bg-accent-strong">
          כניסה לחשבון הדגמה
        </button>
      </form>
      <Link href="/login" className="self-start text-sm font-medium text-accent underline underline-offset-4">
        כניסה עם חשבון אמיתי
      </Link>
    </main>
  );
}
