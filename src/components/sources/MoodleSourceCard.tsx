import { formatDue } from '@/domain/format-due';
import { sourceErrorMessage } from '@/lib/sync/error-messages';
import { connectionLabel } from '@/lib/sync/source-status';
import { ConnectForm } from './ConnectForm';
import { DisconnectButton } from './DisconnectButton';
import { RefreshButton } from './RefreshButton';
import { CARD_HEADING_ID } from './heading-ids';

export type SourceView = {
  id: string;
  urlHost: string;
  status: string;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
  /** Decided on the server: the last attempt failed, or the last success is over 6 hours old. */
  stale: boolean;
  /** The latest successful sync read an export with no items (sync_runs.counts.seen = 0). */
  emptyExport: boolean;
};

// These errors are fixed only by pasting a new link, so the replace form starts open.
const NEEDS_NEW_LINK = new Set(['auth_or_moved', 'bad_content_type', 'invalid_url', 'decrypt', 'no_secret']);

export function MoodleSourceCard({ source }: { source: SourceView }) {
  const { lastSuccessAt, lastErrorCode } = source;

  return (
    <section aria-labelledby={CARD_HEADING_ID} className="flex flex-col gap-4 rounded-md border border-neutral-300 p-4">
      <h2 id={CARD_HEADING_ID} tabIndex={-1} className="text-lg font-semibold">
        מודל
      </h2>
      <p>
        {connectionLabel(source)} · <bdi>{source.urlHost}</bdi>
      </p>
      <p className="text-sm text-text-muted">
        עודכן לאחרונה: {lastSuccessAt ? formatDue(lastSuccessAt) : 'עדיין לא'}
      </p>
      {lastErrorCode ? (
        <p className="text-sm text-accent">שגיאה: {sourceErrorMessage(lastErrorCode)}</p>
      ) : null}
      {source.stale ? <p className="text-sm font-medium">המידע עשוי להיות מיושן</p> : null}
      {source.emptyExport ? (
        <p className="text-sm text-text-muted">
          לא נמצאו אירועים בייצוא האחרון. אם זה לא צפוי, בדוק את הקישור במודל.
        </p>
      ) : null}
      <div className="flex flex-wrap items-start gap-3">
        <RefreshButton />
        <DisconnectButton sourceId={source.id} />
      </div>
      <details open={lastErrorCode !== null && NEEDS_NEW_LINK.has(lastErrorCode)} className="border-t border-neutral-300 pt-3">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">החלפת הקישור</summary>
        <div className="pt-2">
          <ConnectForm />
        </div>
      </details>
    </section>
  );
}
