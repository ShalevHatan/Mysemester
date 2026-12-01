'use client';

import { useActionState } from 'react';
import { sourceErrorMessage } from '@/lib/sync/error-messages';
import { connectMoodleSource, type ConnectState } from '@/app/(app)/settings/sources/actions';

const initial: ConnectState = { error: null };

export function ConnectForm() {
  const [state, action, pending] = useActionState(connectMoodleSource, initial);

  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">
        קישור לוח השנה מהמודל
        <input
          type="text"
          name="url"
          required
          inputMode="url"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          className="min-h-11 rounded-md border border-neutral-500 px-3 font-normal"
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-accent">
          {sourceErrorMessage(state.error)}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="pressable min-h-11 self-start rounded-md border border-neutral-900 px-6 font-medium disabled:opacity-60"
      >
        חבר
      </button>
      {pending ? (
        <p role="status" className="text-sm text-text-muted">
          מתחבר ומסנכרן…
        </p>
      ) : null}
    </form>
  );
}
