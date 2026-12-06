import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FreshDocument } from '@/components/shell/DocumentBoundary';
import { publicEnv } from '@/lib/env';
import { PasswordForm } from '../password-form';

export const metadata: Metadata = { title: 'כניסה לבדיקות', robots: { index: false } };

/**
 * Email and password sign-in for the automated tests and local work. It exists only where
 * NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN is "true" (never when hosted): anywhere else this page is
 * a 404, and the action behind the form refuses as well.
 */
export default function PasswordLoginPage() {
  if (!publicEnv.enablePasswordLogin) notFound();
  return (
    <div className="app-canvas flex min-h-screen items-center justify-center px-4 py-10">
      <FreshDocument />
      <main id="main" tabIndex={-1} className="material flex w-full max-w-md flex-col gap-4 p-7 max-sm:p-5">
        <h1 className="text-card">כניסה לבדיקות (סביבה מקומית בלבד)</h1>
        <PasswordForm />
      </main>
    </div>
  );
}
