import { describe, expect, it } from 'vitest';
import { activityText, actorText, type ActivityRow } from './activity';

/** An activity row with defaults; each test overrides what it is about. */
const row = (over: Partial<ActivityRow>): ActivityRow => ({
  id: '1',
  course_id: 'c',
  kind: 'item_added',
  actor: 'sync',
  title: 'תרגיל 3',
  details: {},
  created_at: '2026-12-02T10:00:00Z',
  ...over,
});

describe('activityText', () => {
  it('words each kind of event in Hebrew, with old and new values', () => {
    expect(activityText(row({ details: { due_at: '2026-12-09T21:59:00Z', source: 'moodle', kind: 'assignment' } }))).toBe(
      'מטלה נוספה מ־Moodle: תרגיל 3 (עד רביעי 9.12, 23:59)',
    );
    expect(activityText(row({ details: { source: 'manual', kind: 'quiz_close' } }))).toBe('בוחן נוסף ידנית: תרגיל 3');
    expect(activityText(row({ kind: 'due_changed', details: { from: '2026-12-09T21:59:00Z', to: '2026-12-10T21:59:00Z' } }))).toBe(
      'המועד של תרגיל 3 השתנה מ־רביעי 9.12, 23:59 ל־חמישי 10.12, 23:59',
    );
    expect(activityText(row({ kind: 'status_changed', details: { from: 'not_started', to: 'done' } }))).toBe('תרגיל 3: סומנה כהושלמה');
    expect(activityText(row({ kind: 'sheet_closed', title: 'דף 2' }))).toBe('דף תרגול נסגר: דף 2');
    expect(activityText(row({ kind: 'note_added', title: 'לחזור על פרק 3' }))).toBe('הערה: לחזור על פרק 3');
    expect(activityText(row({ kind: 'note_added', title: null }))).toBe('נוספה הערה');
    expect(activityText(row({ kind: 'courses_merged', title: 'פיזיקה 1' }))).toBe('הקורס פיזיקה 1 אוחד לקורס הזה');
  });

  it('says who did it', () => {
    expect(actorText('sync')).toBe('מהסנכרון');
    expect(actorText('user')).toBe('שלך');
  });
});
