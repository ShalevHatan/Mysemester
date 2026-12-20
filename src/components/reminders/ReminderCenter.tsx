'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { dismissReminder, setReminderType, snoozeReminder } from '@/app/(app)/reminder-actions';
import { Button } from '@/components/ui/Button';
import { Popover } from '@/components/ui/Popover';
import { toast } from '@/components/ui/Toaster';
import type { ReminderView } from '@/server/reminders/load';

/** The bell: a live count, and the reminders with why each fired, a link to the item, "ראיתי", "דחה למחר" and "השתק תזכורות מסוג זה". */
export function ReminderCenter({ reminders }: { reminders: ReminderView[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const n = reminders.length;

  const run = (action: () => Promise<{ ok: boolean }>, done: string) =>
    start(async () => {
      const r = await action();
      if (!r.ok) {
        toast.error('לא הצלחנו לשמור. נסה שוב.');
        return;
      }
      toast(done);
      router.refresh();
    });

  return (
    <Popover
      trigger={
        <>
          <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5" fill="none">
            <path
              d="M10 3a4.5 4.5 0 00-4.5 4.5v2.6L4 13h12l-1.5-2.9V7.5A4.5 4.5 0 0010 3zM8.2 15.5a1.9 1.9 0 003.6 0"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {n > 0 ? <span className="min-w-5 rounded-full bg-danger px-1.5 text-xs font-semibold tabular-nums text-on-accent">{n}</span> : null}
        </>
      }
      triggerLabel={n === 0 ? 'תזכורות: אין' : `תזכורות: ${n}`}
      triggerVariant="ghost"
      triggerClassName="gap-1 px-3 text-foreground"
      label="תזכורות"
      className="w-[min(24rem,calc(100vw-1rem))]"
    >
      {(close) => (
        <div className="flex flex-col gap-2 p-1" aria-busy={pending}>
          <p className="px-2 pt-1 font-semibold">תזכורות</p>
          {n === 0 ? (
            <p className="px-2 pb-2 text-sm text-text-muted">אין תזכורות. הן מופיעות רק כשמשהו נשאר מאחור.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-separator">
              {reminders.map((r) => (
                <li key={r.key} className="flex flex-col gap-1 px-2 py-2">
                  <Link
                    href={`/courses/${r.courseId}#tasks`}
                    onClick={close}
                    className="font-medium underline decoration-separator decoration-2 underline-offset-4 hover:decoration-current"
                  >
                    <bdi>{r.text}</bdi>
                  </Link>
                  <span className="text-sm text-text-muted">
                    <bdi>{r.courseName}</bdi> · {r.detail}
                    {r.stale ? ' · המידע מהמודל עשוי להיות מיושן' : ''}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    <Button variant="ghost" className="px-2 text-sm" disabled={pending} onClick={() => run(() => dismissReminder(r.key), 'התזכורת הוסרה')}>
                      ראיתי
                    </Button>
                    <Button variant="ghost" className="px-2 text-sm" disabled={pending} onClick={() => run(() => snoozeReminder(r.key), 'נדחה למחר')}>
                      דחה למחר
                    </Button>
                    <Button
                      variant="ghost"
                      className="px-2 text-sm text-text-muted"
                      disabled={pending}
                      onClick={() => run(() => setReminderType(r.reason, false), 'סוג התזכורת כובה. אפשר להפעיל אותו שוב בהגדרות.')}
                    >
                      השתק תזכורות מסוג זה
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <Link href="/settings/notifications" onClick={close} className="px-2 pb-1 text-sm font-medium text-accent underline underline-offset-4">
            הגדרות תזכורות והתראות
          </Link>
        </div>
      )}
    </Popover>
  );
}
