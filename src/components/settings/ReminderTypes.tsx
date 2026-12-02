'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { setReminderType } from '@/app/(app)/reminder-actions';
import { Checkbox } from '@/components/ui/Checkbox';
import { toast } from '@/components/ui/Toaster';
import { REMINDER_TYPE_LABEL, REMINDER_TYPES, type ReminderType } from '@/domain/reminders';

/** Which reminders to show (and push): both on by default. */
export function ReminderTypes({ off }: { off: ReminderType[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <ul className="flex flex-col" aria-busy={pending}>
      {REMINDER_TYPES.map((t) => (
        <li key={t}>
          <Checkbox
            checked={!off.includes(t)}
            label={REMINDER_TYPE_LABEL[t]}
            onCheckedChange={(checked) =>
              start(async () => {
                const r = await setReminderType(t, checked);
                if (!r.ok) toast.error('לא הצלחנו לשמור. נסה שוב.');
                router.refresh();
              })
            }
          />
        </li>
      ))}
    </ul>
  );
}
