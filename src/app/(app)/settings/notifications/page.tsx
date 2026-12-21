import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PushControls } from '@/components/settings/PushControls';
import { ReminderTypes } from '@/components/settings/ReminderTypes';
import { SettingsNav } from '@/components/settings/SettingsNav';
import { REMINDER_TYPES, type ReminderType } from '@/domain/reminders';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';

export const metadata: Metadata = { title: 'תזכורות והתראות' };

/** The reminder switches and the account's subscribed devices. */
async function Settings() {
  const claims = await requireUser();
  const demo = claims.is_anonymous === true;
  const supabase = await createSupabaseServerClient();
  const [settings, devices] = await Promise.all([
    supabase.from('reminder_settings').select('reminder_type, enabled'),
    supabase.from('push_subscriptions').select('id').is('expired_at', null),
  ]);
  const off = (settings.data ?? [])
    .filter((s) => !s.enabled)
    .map((s) => s.reminder_type as ReminderType)
    .filter((t) => REMINDER_TYPES.includes(t));
  const count = (devices.data ?? []).length;
  return (
    <>
      <section aria-labelledby="types-title" className="material flex flex-col gap-3 p-5 md:p-6">
        <h2 id="types-title" className="text-card">
          אילו תזכורות להציג
        </h2>
        <p className="text-sm text-text-muted">תזכורת מופיעה רק כשמשהו נשאר מאחור, פעם אחת לכל פריט וסיבה. אפשר לדחות כל אחת למחר מהפעמון.</p>
        <ReminderTypes off={off} />
      </section>
      <section aria-labelledby="push-title" className="material flex flex-col gap-3 p-5 md:p-6">
        <h2 id="push-title" className="text-card">
          התראות כשהאפליקציה סגורה
        </h2>
        <p className="text-sm text-text-muted">
          כבויות כברירת מחדל. במסך הנעילה מופיעה הודעה כללית בלבד: ״יש פריט לימודים שדורש תשומת לב״.
          {count > 0 ? ` מכשירים פעילים בחשבון: ${count}.` : ''}
        </p>
        {demo ? <p className="text-text-muted">בחשבון הדגמה אין התראות.</p> : <PushControls publicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null} />}
      </section>
    </>
  );
}

export default function NotificationsPage() {
  return (
    <div className="flex max-w-prose flex-col gap-6">
      <h1 className="text-2xl font-semibold">הגדרות</h1>
      <SettingsNav current="notifications" />
      <Suspense
        fallback={
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        }
      >
        <Settings />
      </Suspense>
    </div>
  );
}
