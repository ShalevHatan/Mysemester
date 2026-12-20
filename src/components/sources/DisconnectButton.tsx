'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { disconnectSource } from '@/app/(app)/settings/sources/actions';
import { CARD_HEADING_ID, PAGE_HEADING_ID, YEDION_HEADING_ID } from './heading-ids';
import { useAnnounce } from './SourcesAnnouncer';
import { buttonClasses } from '@/components/ui/Button';

const button = buttonClasses('secondary');

const COPY = {
  moodle: {
    question: 'לנתק את המודל? המטלות שכבר סונכרנו יישארו.',
    done: 'המודל נותק.',
    failed: 'לא הצלחנו לנתק את המודל. נסה שוב.',
    headingId: CARD_HEADING_ID,
  },
  yedion: {
    // Sessions cascade-delete with the source; exams and courses stay.
    question: 'לנתק את הידיעון? השיעורים יוסרו, המבחנים והקורסים יישארו.',
    done: 'הידיעון נותק.',
    failed: 'לא הצלחנו לנתק את הידיעון. נסה שוב.',
    headingId: YEDION_HEADING_ID,
  },
} as const;

/** "נתק" asks first; the source goes only after the confirmation. */
export function DisconnectButton({ sourceId, kind = 'moodle' }: { sourceId: string; kind?: 'moodle' | 'yedion' }) {
  const copy = COPY[kind];
  const questionId = `disconnect-question-${kind}`;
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
          ? { text: copy.failed, isError: true, focusId: copy.headingId }
          : // The Moodle heading goes with its card; the Yedion section heading stays.
            { text: copy.done, isError: false, focusId: kind === 'yedion' ? copy.headingId : PAGE_HEADING_ID },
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
    <div role="group" aria-labelledby={questionId} className="flex flex-col gap-2">
      <p id={questionId}>{copy.question}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onConfirm} disabled={pending} aria-busy={pending} className={buttonClasses('danger')}>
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
