'use client';

import { useActionState } from 'react';
import { sourceErrorMessage } from '@/lib/sync/error-messages';
import { connectSource, type ConnectState } from '@/app/(app)/settings/sources/actions';
import { PAGE_HEADING_ID } from './heading-ids';
import { useAnnounce } from './SourcesAnnouncer';
import { buttonClasses } from '@/components/ui/Button';
import { FIELD } from '@/components/ui/field';

const initial: ConnectState = { error: null };

const COPY = {
  moodle: { label: 'קישור לוח השנה מהמודל', done: 'המודל חובר והסנכרון הושלם.' },
  yedion: { label: 'קישור היומן מתחנת המידע', done: 'הידיעון חובר והסנכרון הושלם.' },
} as const;

/**
 * The field a student pastes a calendar link into, to connect a source or to replace its link.
 * Connecting also runs the first sync, and the result is announced at page level.
 */
export function ConnectForm({
  kind = 'moodle',
  submitLabel = 'חבר',
  primary = false,
}: {
  kind?: 'moodle' | 'yedion';
  /** The button's text ("חבר והמשך" in the first sign-in guide). */
  submitLabel?: string;
  /** The main action of its screen. */
  primary?: boolean;
}) {
  const announce = useAnnounce();
  const copy = COPY[kind];
  const [, action, pending] = useActionState(async (prev: ConnectState, formData: FormData) => {
    const next = await connectSource(kind, prev, formData);
    // This form may unmount on success (the card replaces it), so the result is
    // reported at page level and focus goes to the page heading, which always exists.
    announce({
      text: next.error ? sourceErrorMessage(next.error, kind) : copy.done,
      isError: next.error !== null,
      focusId: PAGE_HEADING_ID,
    });
    return next;
  }, initial);

  return (
    <form action={action} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium">
        {copy.label}
        <input
          type="text"
          name="url"
          required
          inputMode="url"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          className={FIELD}
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className={buttonClasses(primary ? 'primary' : 'secondary', 'self-start')}
      >
        {submitLabel}
      </button>
      {pending ? (
        <p role="status" className="text-sm text-text-muted">
          מתחבר ומסנכרן…
        </p>
      ) : null}
    </form>
  );
}
