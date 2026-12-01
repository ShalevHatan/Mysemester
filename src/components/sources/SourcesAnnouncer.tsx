'use client';

import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react';
import { PAGE_HEADING_ID } from './heading-ids';


type Announcement = { text: string; isError: boolean; focusId: string; n: number };
type Announce = (a: { text: string; isError: boolean; focusId: string }) => void;

const AnnounceContext = createContext<Announce>(() => {});
const MessageContext = createContext<Announcement | null>(null);

/** Lets the connect, refresh and disconnect controls report a result that outlives them. */
export function useAnnounce(): Announce {
  return use(AnnounceContext);
}

/**
 * Page-level result reporting for the sources screen. A control may unmount when its
 * action succeeds (the connect form becomes the card, the card becomes the form), so
 * the result text and the focus move live here, above the part that re-renders.
 */
export function SourcesAnnouncer({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Announcement | null>(null);
  const announce = useCallback<Announce>((a) => setMessage((m) => ({ ...a, n: (m?.n ?? 0) + 1 })), []);

  useEffect(() => {
    if (!message) return;
    const target = document.getElementById(message.focusId) ?? document.getElementById(PAGE_HEADING_ID);
    target?.focus();
  }, [message]);

  return (
    <AnnounceContext value={announce}>
      <MessageContext value={message}>{children}</MessageContext>
    </AnnounceContext>
  );
}

/** The live regions. Both stay rendered (never display:none) so assistive technology picks up every change. */
export function SourcesAnnouncement() {
  const message = use(MessageContext);
  return (
    <div className="flex flex-col gap-1">
      <p role="status" className="text-sm text-text-muted">
        {message && !message.isError ? message.text : ''}
      </p>
      <p role="alert" className="text-sm text-danger">
        {message?.isError ? message.text : ''}
      </p>
    </div>
  );
}
