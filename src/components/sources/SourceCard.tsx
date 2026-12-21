import { formatDue } from '@/domain/format-due';
import type { SourceHealth } from '@/domain/source-health';
import { sourceErrorMessage } from '@/lib/sync/error-messages';
import { ConnectForm } from './ConnectForm';
import { DisconnectButton } from './DisconnectButton';
import { RefreshButton } from './RefreshButton';
import { CARD_HEADING_ID, YEDION_HEADING_ID } from './heading-ids';

export type SourceKindView = 'moodle' | 'yedion';

/** A connected source as its card shows it. */
export type SourceView = {
  id: string;
  urlHost: string;
  /** "מחובר", "החיבור נכשל" or "עדיין לא סונכרן". */
  label: SourceHealth['label'];
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
  /** The link stopped working and only a new one fixes it, so the replace form starts open. */
  accessLost: boolean;
  /** Decided on the server: the last attempt failed, or the last success is older than twice the kind's cadence (6h Moodle, 12h Yedion). */
  stale: boolean;
  /** The latest successful sync read an export with no items (sync_runs.counts.seen = 0). */
  emptyExport: boolean;
  /** Yedion only: what the source holds now. */
  totals?: { sessions: number; exams: number };
};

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

/** Each source's title, and the id of its card's heading (focus is moved there after an action). */
export const SOURCE_TITLE: Record<SourceKindView, string> = { moodle: COPY.moodle.title, yedion: COPY.yedion.title };
export const SOURCE_HEADING_ID: Record<SourceKindView, string> = {
  moodle: COPY.moodle.headingId,
  yedion: COPY.yedion.headingId,
};

/**
 * A connected source: its state, its last sync and any error, with "רענן עכשיו", disconnect and a form
 * to replace the link (open from the start when the link stopped working).
 */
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
      <details open={source.accessLost} className="border-t border-neutral-300 pt-3">
        <summary className="flex min-h-11 cursor-pointer items-center font-medium">החלפת הקישור</summary>
        <div className="pt-2">
          <ConnectForm kind={kind} />
        </div>
      </details>
    </section>
  );
}
