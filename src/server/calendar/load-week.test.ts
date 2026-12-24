import { describe, expect, it } from 'vitest';
import { fakeSupabase } from '../../../tests/fake-supabase';
import { loadCalendarInput } from './load-week';

describe('loadCalendarInput', () => {
  it('reads class sessions by whole weeks, and exams and study time by the days asked', async () => {
    const db = fakeSupabase();
    // A Thursday alone: a class meeting the student moved to it came from another day of its week.
    await loadCalendarInput(db.client as never, '2026-12-10', '2026-12-10');
    // Sunday 6.12 to Sunday 13.12 in Jerusalem (UTC+2), then the Thursday itself.
    expect(db.args('gte')).toEqual([['starts_at', '2026-12-05T22:00:00.000Z'], ['starts_at', '2026-12-09T22:00:00.000Z'], ['day', '2026-12-10']]);
    expect(db.args('lt')).toEqual([['starts_at', '2026-12-12T22:00:00.000Z'], ['starts_at', '2026-12-10T22:00:00.000Z']]);
  });

  it('reads where a moved meeting is now, with its rule', async () => {
    const db = fakeSupabase();
    await loadCalendarInput(db.client as never, '2026-12-10', '2026-12-10');
    expect(db.args('select').at(-2)).toEqual(['id, course_id, session_type, weekday, start_time, on_date, new_date, new_start_time, new_end_time']);
  });

  it('reads every make-up of missed study time apart from the days asked: it may lie outside them', async () => {
    const db = fakeSupabase();
    await loadCalendarInput(db.client as never, '2026-12-10', '2026-12-10');
    expect(db.args('select').at(-1)).toEqual(['makeup_of, day, start_time']);
    expect(db.args('not')).toEqual([['makeup_of', 'is', null]]);
    expect(db.args('select').some(([columns]) => String(columns).includes('note, outcome'))).toBe(true);
  });
});
