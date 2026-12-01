'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { disconnectSource } from '@/app/(app)/settings/sources/actions';
import { CARD_HEADING_ID, PAGE_HEADING_ID } from './heading-ids';
import { useAnnounce } from './SourcesAnnouncer';

const button = 'pressable min-h-11 rounded-md border border-neutral-900 px-6 font-medium disabled:opacity-60';

/** "נתק" asks first; the source goes only after the confirmation. */
export function DisconnectButton({ sourceId }: { sourceId: string }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const announce = useAnnounce();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  // Focus the safe choice when the question opens, and return to "נתק" when it closes.
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (wasConfirming.current) openRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const onConfirm = () => {
    start(async () => {
      const { error } = await disconnectSource(sourceId);
      announce(
        error
          ? { text: 'לא הצלחנו לנתק את המודל. נסה שוב.', isError: true, focusId: CARD_HEADING_ID }
          : { text: 'המודל נותק.', isError: false, focusId: PAGE_HEADING_ID },
      );
      if (error) setConfirming(false);
    });
  };

  if (!confirming) {
    return (
      <button ref={openRef} type="button" onClick={() => setConfirming(true)} className={button}>
        נתק
      </button>
    );
  }

  return (
    <div role="group" aria-labelledby="disconnect-question" className="flex flex-col gap-2">
      <p id="disconnect-question">לנתק את המודל? המטלות שכבר סונכרנו יישארו.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onConfirm} disabled={pending} aria-busy={pending} className={button}>
          נתק
        </button>
        <button
          ref={cancelRef}
          type="button"
          onClick={() => setConfirming(false)}
          disabled={pending}
          className={button}
        >
          ביטול
        </button>
      </div>
      {pending ? (
        <p role="status" className="text-sm text-text-muted">
          מנתק…
        </p>
      ) : null}
    </div>
  );
}
