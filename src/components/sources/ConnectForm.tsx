'use client';

import { useActionState } from 'react';
import { sourceErrorMessage } from '@/lib/sync/error-messages';
import { connectMoodleSource, type ConnectState } from '@/app/(app)/settings/sources/actions';
import { PAGE_HEADING_ID } from './heading-ids';
import { useAnnounce } from './SourcesAnnouncer';

const initial: ConnectState = { error: null };

export function ConnectForm() {
  const announce = useAnnounce();
  const [, action, pending] = useActionState(async (prev: ConnectState, formData: FormData) => {
    const next = await connectMoodleSource(prev, formData);
    // This form may unmount on success (the card replaces it), so the result is
    // reported at page level and focus goes to the page heading, which always exists.
    announce({
      text: next.error ? sourceErrorMessage(next.error) : 'המודל חובר והסנכרון הושלם.',
      isError: next.error !== null,
      focusId: PAGE_HEADING_ID,
    });
    return next;
  }, initial);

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
