import { describe, expect, it } from 'vitest';
import { refreshMessage, sourceErrorMessage } from './error-messages';

const INVALID = 'זה לא קישור ייצוא של לוח השנה במודל. העתק את הקישור מ״ייצוא לוח שנה״ ← ״קבל כתובת לוח שנה״.';

describe('sourceErrorMessage', () => {
  it.each(['auth_or_moved', 'bad_content_type', 'decrypt', 'no_secret', 'invalid_url', 'http_4xx'])(
    'maps %s to the paste-a-new-link message',
    (code) => {
      expect(sourceErrorMessage(code)).toBe('הקישור למודל כבר לא עובד. צור קישור חדש במודל והדבק אותו כאן.');
    },
  );
  it.each(['not_https', 'host_not_allowed', 'path_not_allowed', 'missing_params', 'invalid'])(
    'maps %s to the not-an-export-link message',
    (code) => {
      expect(sourceErrorMessage(code)).toBe(INVALID);
    },
  );
  it.each(['network', 'timeout', 'http_5xx'])('maps %s to unavailable', (code) => {
    expect(sourceErrorMessage(code)).toBe('המודל לא זמין כרגע. ננסה שוב אוטומטית.');
  });
  it.each(['rate_limited', 'cooldown'])('maps %s to the refreshed-just-now message', (code) => {
    expect(sourceErrorMessage(code)).toBe('רוענן ממש עכשיו. אפשר לרענן שוב בעוד כמה דקות.');
  });
  it('maps host_busy', () => {
    expect(sourceErrorMessage('host_busy')).toBe('המודל עמוס כרגע. ננסה שוב אוטומטית.');
  });
  it('falls back for anything else', () => {
    expect(sourceErrorMessage('parse')).toBe('הסנכרון נכשל. ננסה שוב אוטומטית.');
    expect(sourceErrorMessage('whatever')).toBe('הסנכרון נכשל. ננסה שוב אוטומטית.');
  });
});

describe('refreshMessage', () => {
  it('reports success when every source synced', () => {
    expect(refreshMessage([{ sourceId: 's', outcome: 'success' }])).toEqual({ text: 'הסנכרון הושלם.', isError: false });
  });
  it('reports an error by its code', () => {
    expect(refreshMessage([{ sourceId: 's', outcome: 'error', code: 'timeout' }])).toEqual({
      text: 'המודל לא זמין כרגע. ננסה שוב אוטומטית.',
      isError: true,
    });
  });
  it('reports a cooldown skip as rate limited, never as success', () => {
    expect(refreshMessage([{ sourceId: 's', outcome: 'skipped_locked', code: 'cooldown' }])).toEqual({
      text: 'רוענן ממש עכשיו. אפשר לרענן שוב בעוד כמה דקות.',
      isError: true,
    });
  });
  it('reports a busy host', () => {
    expect(refreshMessage([{ sourceId: 's', outcome: 'skipped_locked', code: 'host_busy' }])).toEqual({
      text: 'המודל עמוס כרגע. ננסה שוב אוטומטית.',
      isError: true,
    });
  });
  it('says there is nothing to refresh', () => {
    expect(refreshMessage([])).toEqual({ text: 'אין מקורות לרענון.', isError: false });
  });
});
