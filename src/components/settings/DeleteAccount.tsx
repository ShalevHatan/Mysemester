'use client';

import { useActionState, useId, useState } from 'react';
import { deleteAccount, type DeleteState } from '@/app/(app)/settings/account/actions';
import { unsubscribeThisDevice } from '@/components/settings/PushControls';
import { Button } from '@/components/ui/Button';

/** Account deletion: what goes, an explicit "מחק" to confirm, then everything is removed. */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<DeleteState, FormData>(async (prev, form) => {
    // Only once the word is right (the server checks the same word): a mistyped confirmation must not
    // turn off this device's reminders while the account stays.
    if (String(form.get('confirm') ?? '').trim() === 'מחק') await unsubscribeThisDevice();
    return deleteAccount(prev, form);
  }, { error: null });
  const id = useId();

  if (!open) {
    return (
      <Button variant="secondary" className="self-start px-5 text-danger" onClick={() => setOpen(true)}>
        מחיקת החשבון
      </Button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border border-danger/40 bg-danger-bg p-4" aria-busy={pending}>
      <p className="font-semibold text-danger">המחיקה סופית ואי אפשר לבטל אותה.</p>
      <p className="text-sm">
        יימחקו: הקורסים, המטלות והסטטוסים שלך, דפי התרגול, היומן והזמנים התפוסים, ההערות, ציר הפעילות, התזכורות, המינויים להתראות והקישורים המוצפנים למודל ולידיעון.
      </p>
      <label htmlFor={id} className="flex flex-col gap-1 text-sm font-medium">
        כדי לאשר, הקלד ״מחק״
        <input
          id={id}
          name="confirm"
          autoComplete="off"
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? `${id}-error` : undefined}
          className="min-h-11 rounded-md border border-checkbox-border bg-white px-3 font-normal"
        />
      </label>
      {state.error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="pressable inline-flex min-h-11 items-center rounded-[10px] bg-danger px-5 font-medium text-on-accent disabled:opacity-60"
        >
          מחק את החשבון לצמיתות
        </button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          ביטול
        </Button>
      </div>
    </form>
  );
}
