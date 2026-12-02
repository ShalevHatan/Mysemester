import Link from 'next/link';

/**
 * Shown when the Moodle link stopped working, which usually means the institutional account was
 * closed (design §9): the data stays, the app keeps working, and the account can still be deleted.
 */
export function AccessLostBanner() {
  return (
    <div role="status" className="flex flex-col gap-1 rounded-xl border border-warning/40 bg-warning-bg p-4">
      <p className="font-semibold text-warning">הסנכרון עם המודל נכשל</p>
      <p className="text-sm">
        הקישור למודל כבר לא עובד. זה קורה כשנוצר קישור חדש או כשהגישה לחשבון המוסדי נסגרה. כל הנתונים שלך נשמרו ואפשר להמשיך להשתמש באתר.{' '}
        <Link href="/settings/sources" className="font-medium text-accent underline underline-offset-4">
          לחיבור קישור חדש
        </Link>{' '}
        ·{' '}
        <Link href="/settings/account" className="font-medium text-accent underline underline-offset-4">
          לחשבון ולמחיקה
        </Link>
      </p>
    </div>
  );
}
