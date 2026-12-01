import { describe, expect, it } from 'vitest';
import { sourceErrorMessage } from './error-messages';

const INVALID = 'זה לא קישור ייצוא של לוח השנה במודל. העתק את הקישור מ״ייצוא לוח שנה״ ← ״קבל כתובת לוח שנה״.';

describe('sourceErrorMessage', () => {
  it('maps auth_or_moved and bad_content_type to the expired-link message', () => {
    const msg = 'הקישור למודל כבר לא עובד. צור קישור חדש במודל והדבק אותו כאן.';
    expect(sourceErrorMessage('auth_or_moved')).toBe(msg);
    expect(sourceErrorMessage('bad_content_type')).toBe(msg);
  });
  it.each(['not_https', 'host_not_allowed', 'path_not_allowed', 'missing_params', 'invalid'])(
    'maps %s to the not-an-export-link message',
    (code) => {
      expect(sourceErrorMessage(code)).toBe(INVALID);
    },
  );
  it.each(['network', 'timeout', 'http_5xx'])('maps %s to unavailable', (code) => {
    expect(sourceErrorMessage(code)).toBe('המודל לא זמין כרגע. ננסה שוב אוטומטית.');
  });
  it('maps rate_limited', () => {
    expect(sourceErrorMessage('rate_limited')).toBe('רוענן ממש עכשיו. אפשר לרענן שוב בעוד כמה דקות.');
  });
  it('falls back for anything else', () => {
    expect(sourceErrorMessage('parse')).toBe('הסנכרון נכשל. ננסה שוב אוטומטית.');
    expect(sourceErrorMessage('whatever')).toBe('הסנכרון נכשל. ננסה שוב אוטומטית.');
  });
});
