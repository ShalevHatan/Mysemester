import { formatDue } from '@/domain/format-due';
import type { SourceHealth } from '@/domain/source-health';
import { sourceErrorMessage } from '@/lib/sync/error-messages';
import { ConnectForm } from './ConnectForm';
import { DisconnectButton } from './DisconnectButton';
import { RefreshButton } from './RefreshButton';
import { CARD_HEADING_ID, YEDION_HEADING_ID } from './heading-ids';

export type SourceKindView = 'moodle' | 'yedion';

export type SourceView = {
  id: string;
  urlHost: string;
  /** "מחובר", "החיבור נכשל" or "עדיין לא סונכרן". */
  label: SourceHealth['label'];
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
  /** Decided on the server: the last attempt failed, or the last success is older than twice the kind's cadence (6h Moodle, 12h Yedion). */
  stale: boolean;
  /** The latest successful sync read an export with no items (sync_runs.counts.seen = 0). */
  emptyExport: boolean;
  /** Yedion only: what the source holds now. */
  totals?: { sessions: number; exams: number };
};

// These errors are fixed only by pasting a new link, so the replace form starts open.
const NEEDS_NEW_LINK = new Set(['auth_or_moved', 'bad_content_type', 'invalid_url', 'decrypt', 'no_secret']);

const COPY = {
  moodle: {
    title: 'מודל',
    headingId: CARD_HEADING_ID,
    empty: 'לא נמצאו אירועים בייצוא האחרון. אם זה לא צפוי, בדוק את הקישור במודל.',
  },
  yedion: {
    title: 'ידיעון (תחנת המידע)',
    headingId: YEDION_HEADING_ID,
    empty: 'לא נמצאו אירועים ביומן האחרון. אם זה לא צפוי, בדוק את הקישור בתחנת המידע.',
  },
} as const;

export const SOURCE_TITLE: Record<SourceKindView, string> = { moodle: COPY.moodle.title, yedion: COPY.yedion.title };
export const SOURCE_HEADING_ID: Record<SourceKindView, string> = {
  moodle: COPY.moodle.headingId,
  yedion: COPY.yedion.headingId,
};

export function SourceCard({ kind, source }: { kind: SourceKindView; source: SourceView }) {
  const { lastSuccessAt, lastErrorCode, totals } = source;
  const copy = COPY[kind];

  return (
    <section aria-labelledby={copy.headingId} className="flex flex-col gap-4 rounded-md border border-neutral-300 p-4">
      <h2 id={copy.headingId} tabIndex={-1} className="text-lg font-semibold">
        {copy.title}
      </h2>
      <p>
        {source.label} · <bdi>{source.urlHost}</bdi>
      </p>
      {totals && lastSuccessAt ? (
        <p>
          {totals.sessions} שיעורים, {totals.exams} מבחנים
        </p>
      ) : null}
      <p className="text-sm text-text-muted">
        עודכן לאחרונה: {lastSuccessAt ? formatDue(lastSuccessAt) : 'עדיין לא סונכרן'}
      </p>
      {lastErrorCode ? (
        <p className="text-sm text-danger">שגיאה: {sourceErrorMessage(lastErrorCode, kind)}</p>
      ) : null}
      {source.stale ? <p className="text-sm font-medium">המידע עשוי להיות מיושן</p> : null}
      {source.emptyExport ? <p className="text-sm text-text-muted">{copy.empty}</p> : null}
      <div className="flex flex-wrap items-start gap-3">
        <RefreshButton focusId={copy.headingId} />
        <DisconnectButton sourceId={source.id} kind={kind} />
      </div>
      <details open={lastErrorCode !== null && NEEDS_NEW_LINK.has(lastErrorCode)} className="border-t border-neutral-300 pt-3">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">החלפת הקישור</summary>
        <div className="pt-2">
          <ConnectForm kind={kind} />
        </div>
      </details>
    </section>
  );
}
