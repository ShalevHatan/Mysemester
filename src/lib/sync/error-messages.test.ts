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

describe('sourceErrorMessage for yedion', () => {
  it('maps auth_or_moved to the Yedion message', () => {
    expect(sourceErrorMessage('auth_or_moved', 'yedion')).toBe(
      'הקישור לידיעון כבר לא עובד. העתק שוב את קישור היומן מתחנת המידע והדבק אותו כאן.',
    );
  });
  it('maps the other Yedion variants', () => {
    expect(sourceErrorMessage('invalid', 'yedion')).toBe(
      'זה לא קישור היומן האישי מתחנת המידע. העתק את הקישור לסנכרון היומן מתחנת המידע.',
    );
    expect(sourceErrorMessage('timeout', 'yedion')).toBe('תחנת המידע לא זמינה כרגע. ננסה שוב אוטומטית.');
    expect(sourceErrorMessage('host_busy', 'yedion')).toBe('תחנת המידע עמוסה כרגע. ננסה שוב אוטומטית.');
  });
  it('maps empty_export for each kind', () => {
    expect(sourceErrorMessage('empty_export', 'yedion')).toBe(
      'היומן מהידיעון הגיע ריק, ולכן לא עדכנו כלום. אם זה לא צפוי, בדוק את הקישור בתחנת המידע.',
    );
    expect(sourceErrorMessage('empty_export', 'moodle')).toBe(
      'היומן מהמודל הגיע ריק, ולכן לא עדכנו כלום. אם זה לא צפוי, בדוק את הקישור במודל.',
    );
  });
  it('maps unrecognized for each kind: nothing in the file could be read', () => {
    expect(sourceErrorMessage('unrecognized', 'moodle')).toBe(
      'לא זיהינו אף מטלה בקובץ מהמודל, ולכן לא עדכנו כלום. אם שפת הממשק שלך במודל אינה עברית, העבר אותה לעברית ונסה שוב.',
    );
    expect(sourceErrorMessage('unrecognized', 'yedion')).toBe(
      'לא הצלחנו לקרוא אף אירוע ביומן מהידיעון, ולכן לא עדכנו כלום. ננסה שוב אוטומטית.',
    );
  });
  it('never mentions Moodle for any known code', () => {
    const codes = ['auth_or_moved', 'bad_content_type', 'decrypt', 'no_secret', 'invalid_url', 'http_4xx',
      'not_https', 'host_not_allowed', 'path_not_allowed', 'missing_params', 'invalid', 'network', 'timeout',
      'http_5xx', 'rate_limited', 'cooldown', 'host_busy', 'parse', 'empty_export', 'unrecognized'];
    for (const c of codes) expect(sourceErrorMessage(c, 'yedion')).not.toContain('מודל');
  });
  it('shares codes that do not mention Moodle', () => {
    expect(sourceErrorMessage('cooldown', 'yedion')).toBe(sourceErrorMessage('cooldown', 'moodle'));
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
  it('words a Yedion failure for the Yedion', () => {
    expect(
      refreshMessage([
        { sourceId: 'm', outcome: 'success', kind: 'moodle' },
        { sourceId: 'y', outcome: 'error', code: 'timeout', kind: 'yedion' },
      ]),
    ).toEqual({ text: 'תחנת המידע לא זמינה כרגע. ננסה שוב אוטומטית.', isError: true });
  });
});

