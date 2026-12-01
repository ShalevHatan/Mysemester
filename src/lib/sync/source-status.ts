export type SourceStatusView = {
  status: string;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
};

/**
 * "החיבור נכשל" when the source is in error, or no sync ever succeeded and the last attempt failed.
 * "עדיין לא סונכרן" before the first successful sync (e.g. the first attempt was deferred by the cooldown):
 * "מחובר" is shown only once data has actually arrived.
 */
export function connectionLabel({
  status,
  lastSuccessAt,
  lastErrorCode,
}: SourceStatusView): 'מחובר' | 'החיבור נכשל' | 'עדיין לא סונכרן' {
  if (status === 'error' || (lastSuccessAt === null && lastErrorCode !== null)) return 'החיבור נכשל';
  return lastSuccessAt === null ? 'עדיין לא סונכרן' : 'מחובר';
}
