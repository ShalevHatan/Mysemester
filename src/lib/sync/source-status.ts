export type SourceStatusView = {
  status: string;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
};

/** "החיבור נכשל" when the source is in error, or no sync ever succeeded and the last attempt failed. */
export function connectionLabel({ status, lastSuccessAt, lastErrorCode }: SourceStatusView): 'מחובר' | 'החיבור נכשל' {
  const failed = status === 'error' || (lastSuccessAt === null && lastErrorCode !== null);
  return failed ? 'החיבור נכשל' : 'מחובר';
}
