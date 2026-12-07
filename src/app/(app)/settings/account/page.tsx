import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { DeleteAccount } from '@/components/settings/DeleteAccount';
import { SettingsNav } from '@/components/settings/SettingsNav';
import { requireUser } from '@/server/auth/require-user';

export const metadata: Metadata = { title: 'חשבון ופרטיות' };

export default async function AccountPage() {
  // Opt out of prerendering first: token expiry checks read the current time.
  await connection();
  await requireUser();
  return (
    <div className="flex max-w-prose flex-col gap-6">
      <h1 className="text-2xl font-semibold">הגדרות</h1>
      <SettingsNav current="account" />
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
      <section aria-labelledby="delete-title" className="material flex flex-col gap-3 p-5 md:p-6">
        <h2 id="delete-title" className="text-card">
          מחיקת החשבון
        </h2>
        <p className="text-sm text-text-muted">כל הנתונים שלך יימחקו מיד, מכל הטבלאות. כדי להשתמש שוב, תצטרך להתחבר ולחבר את המקורות מחדש.</p>
        <DeleteAccount />
      </section>
    </div>
  );
}
