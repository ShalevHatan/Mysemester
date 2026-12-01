import { describe, expect, it } from 'vitest';
import { parseAllocation, parseBlock, parseOccurrenceMove } from './calendar-input';

const ID = '11111111-1111-4111-8111-111111111111';

describe('parseAllocation', () => {
  it('accepts a target, a day and hours/minutes, with an optional start', () => {
    expect(parseAllocation({ targetKind: 'assignment', targetId: ID, day: '2026-11-03', hours: '1', minutes: '30', start: '' })).toEqual({
      ok: true,
      value: { target: { kind: 'assignment', id: ID }, day: '2026-11-03', durationMinutes: 90, startTime: null },
    });
    const timed = parseAllocation({ targetKind: 'sheet', targetId: ID, day: '2026-11-03', hours: '0', minutes: '45', start: '09:15' });
    expect(timed.ok && timed.value.startTime).toBe('09:15');
  });

  it('names what is missing', () => {
    expect(parseAllocation({ targetKind: '', targetId: '', day: '', hours: '0', minutes: '0', start: '' })).toEqual({
      ok: false,
      errors: { target: 'בחר על מה לעבוד', day: 'בחר יום', duration: 'כמה זמן? לפחות 5 דקות' },
    });
  });

  it('refuses a session that would cross midnight', () => {
    const r = parseAllocation({ targetKind: 'course', targetId: ID, day: '2026-11-03', hours: '2', minutes: '0', start: '23:00' });
    expect(r).toEqual({ ok: false, errors: { start: 'המפגש חייב להסתיים עד חצות' } });
  });
});

describe('parseBlock', () => {
  it('accepts a once block with the default title', () => {
    expect(parseBlock({ title: ' ', date: '2026-11-03', start: '16:00', end: '20:00', repeatsWeekly: false, repeatUntil: '' })).toEqual({
      ok: true,
      value: { title: 'תפוס', date: '2026-11-03', start: '16:00', end: '20:00', repeatsWeekly: false, repeatUntil: null },
    });
  });

  it('a weekly block needs an end date on or after its first day', () => {
    expect(parseBlock({ title: 'עבודה', date: '2026-11-03', start: '16:00', end: '20:00', repeatsWeekly: true, repeatUntil: '' }).ok).toBe(false);
    expect(parseBlock({ title: 'עבודה', date: '2026-11-03', start: '16:00', end: '20:00', repeatsWeekly: true, repeatUntil: '2026-11-01' }).ok).toBe(false);
    const ok = parseBlock({ title: 'עבודה', date: '2026-11-03', start: '16:00', end: '20:00', repeatsWeekly: true, repeatUntil: '2027-02-01' });
    expect(ok.ok && ok.value.repeatUntil).toBe('2027-02-01');
  });

  it('the end must be after the start', () => {
    expect(parseBlock({ title: '', date: '2026-11-03', start: '16:00', end: '16:00', repeatsWeekly: false, repeatUntil: '' })).toEqual({
      ok: false,
      errors: { end: 'שעת הסיום אחרי שעת ההתחלה' },
    });
  });
});

describe('parseOccurrenceMove', () => {
  it('accepts a new day and hours', () => {
    expect(parseOccurrenceMove({ date: '2026-11-04', start: '10:00', end: '12:00' })).toEqual({
      ok: true,
      value: { date: '2026-11-04', start: '10:00', end: '12:00' },
    });
    expect(parseOccurrenceMove({ date: '', start: '10:00', end: '09:00' }).ok).toBe(false);
  });
});
