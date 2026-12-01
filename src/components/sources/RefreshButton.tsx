'use client';

import { useTransition } from 'react';
import { refreshSources } from '@/app/(app)/settings/sources/actions';
import { refreshMessage } from '@/lib/sync/error-messages';
import { CARD_HEADING_ID } from './heading-ids';
import { useAnnounce } from './SourcesAnnouncer';

/** Syncs every active source; the result is announced and focus goes to `focusId` (this card's heading). */
export function RefreshButton({ focusId = CARD_HEADING_ID }: { focusId?: string }) {
  const [pending, start] = useTransition();
  const announce = useAnnounce();

  const onClick = () => {
    start(async () => {
      const { results } = await refreshSources();
      announce({ ...refreshMessage(results), focusId });
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        aria-busy={pending}
        className="pressable min-h-11 rounded-md border border-neutral-900 px-6 font-medium disabled:opacity-60"
      >
        רענן עכשיו
      </button>
      {pending ? (
        <p role="status" className="text-sm text-text-muted">
          מסנכרן…
        </p>
      ) : null}
    </div>
  );
}
