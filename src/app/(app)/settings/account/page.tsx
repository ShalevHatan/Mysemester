import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { DeleteAccount } from '@/components/settings/DeleteAccount';
import { SettingsNav } from '@/components/settings/SettingsNav';
import { SignOutForm } from '@/components/shell/SignOutForm';
import { requireUser } from '@/server/auth/require-user';

export const metadata: Metadata = { title: 'חשבון ופרטיות' };

// Reading the session is request-time work, so it sits inside Suspense, like the other settings pages.
async function Account() {
  await requireUser();
  return (
    <>
      <section aria-labelledby="privacy-title" className="material flex flex-col gap-3 p-5 md:p-6">
        <h2 id="privacy-title" className="text-card">
          פרטיות
        </h2>
        <p>
          אנחנו שומרים רק את מה שצריך כדי להראות לך את הסמסטר: מטלות ומבחנים מהמקורות שחיברת, והנתונים שהזנת. הקישורים למודל ולידיעון נשמרים מוצפנים.
        </p>
        <Link href="/privacy" className="self-start font-medium text-accent underline underline-offset-4">
          מדיניות הפרטיות המלאה
        </Link>
      </section>
      <section aria-labelledby="sessions-title" className="material flex flex-col gap-3 p-5 md:p-6">
        <h2 id="sessions-title" className="text-card">
          מכשירים מחוברים
        </h2>
        <p className="text-sm text-text-muted">שכחת להתנתק במחשב אחר, למשל במעבדה? אפשר לצאת מהחשבון בכל המכשירים בבת אחת, כולל זה.</p>
        <SignOutForm everywhere />
      </section>
      <section aria-labelledby="delete-title" className="material flex flex-col gap-3 p-5 md:p-6">
        <h2 id="delete-title" className="text-card">
          מחיקת החשבון
        </h2>
        <p className="text-sm text-text-muted">כל הנתונים שלך יימחקו מיד, מכל הטבלאות. כדי להשתמש שוב, תצטרך להתחבר ולחבר את המקורות מחדש.</p>
        <DeleteAccount />
      </section>
    </>
  );
}

export default function AccountPage() {
  return (
    <div className="flex max-w-prose flex-col gap-6">
      <h1 className="text-2xl font-semibold">הגדרות</h1>
      <SettingsNav current="account" />
      <Suspense
        fallback={
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        }
      >
        <Account />
      </Suspense>
    </div>
  );
}
