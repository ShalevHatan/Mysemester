import { formatDue } from '@/domain/format-due';

const SOURCE: Record<string, string> = { moodle: 'Moodle', yedion: 'הידיעון' };

/** When the report was made, and the last successful sync of each source. */
export function ReportMeta({ generatedAt, sources }: { generatedAt: string; sources: { kind: string; lastSuccessAt: string | null }[] }) {
  return (
    <p className="text-sm text-text-muted">
      הופק: <span className="tabular-nums">{formatDue(generatedAt)}</span>
      {sources.map((s) => (
        <span key={s.kind}>
          {' '}
          · סנכרון אחרון מ{SOURCE[s.kind] ?? s.kind}: <span className="tabular-nums">{s.lastSuccessAt ? formatDue(s.lastSuccessAt) : 'עדיין לא'}</span>
        </span>
      ))}
      {sources.length === 0 ? ' · אין מקורות מחוברים' : null}
    </p>
  );
}
