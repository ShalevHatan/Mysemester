import { describe, expect, it } from 'vitest';
import { parseManualItem, toLocalFields } from './manual-item';

const COURSE = '11111111-1111-4111-8111-111111111111';
const base = { kind: 'assignment', title: 'תרגיל 3', courseId: COURSE, date: '2026-12-09', time: '23:59' };

describe('parseManualItem', () => {
  it('turns a Jerusalem date and time into a UTC instant (winter, UTC+2)', () => {
    const r = parseManualItem(base);
    expect(r).toEqual({
      ok: true,
      value: { kind: 'assignment', title: 'תרגיל 3', courseId: COURSE, dueAt: '2026-12-09T21:59:00.000Z', dueHasTime: true, topic: null },
    });
  });

  it('uses summer time (UTC+3) in summer', () => {
    const r = parseManualItem({ ...base, date: '2027-06-01', time: '10:00' });
    expect(r.ok && r.value.dueAt).toBe('2027-06-01T07:00:00.000Z');
  });

  it('takes an empty time as "due on the day": the end of that day, marked as having no hour', () => {
    const r = parseManualItem({ ...base, time: '' });
    expect(r.ok && r.value.dueAt).toBe('2026-12-09T21:59:00.000Z');
    expect(r.ok && r.value.dueHasTime).toBe(false);
  });

  it('keeps the end of the local day across a clock change (summer, UTC+3)', () => {
    const r = parseManualItem({ ...base, date: '2027-06-01', time: '' });
    expect(r.ok && r.value.dueAt).toBe('2027-06-01T20:59:00.000Z');
    expect(r.ok && r.value.dueHasTime).toBe(false);
  });

  it('marks an item with an explicit time as having an hour, 23:59 included', () => {
    const r = parseManualItem({ ...base, time: '23:59' });
    expect(r.ok && r.value.dueHasTime).toBe(true);
  });

  it('trims the topic, and treats a blank one as no topic', () => {
    const withTopic = parseManualItem({ ...base, topic: '  רקורסיה ' });
    expect(withTopic.ok && withTopic.value.topic).toBe('רקורסיה');
    const blank = parseManualItem({ ...base, topic: '   ' });
    expect(blank.ok && blank.value.topic).toBeNull();
  });

  it('refuses a topic longer than 80 characters', () => {
    const r = parseManualItem({ ...base, topic: 'x'.repeat(81) });
    expect(r).toEqual({ ok: false, errors: { topic: 'עד 80 תווים' } });
  });

  it('trims the title and accepts a quiz', () => {
    const r = parseManualItem({ ...base, kind: 'quiz_close', title: '  בוחן אמצע  ' });
    expect(r.ok && r.value).toMatchObject({ kind: 'quiz_close', title: 'בוחן אמצע' });
  });

  it('names every missing field in the student\'s words', () => {
    const r = parseManualItem({ kind: 'assignment', title: ' ', courseId: '', date: '', time: '' });
    expect(r).toEqual({ ok: false, errors: { title: 'צריך שם', courseId: 'בחר קורס', date: 'בחר תאריך' } });
  });

  it('refuses an unknown kind, a bad course id, an impossible date or time, and a long title', () => {
    expect(parseManualItem({ ...base, kind: 'quiz_open' }).ok).toBe(false);
    expect(parseManualItem({ ...base, courseId: 'x' }).ok).toBe(false);
    expect(parseManualItem({ ...base, date: '2026-02-30' }).ok).toBe(false);
    expect(parseManualItem({ ...base, time: '25:00' }).ok).toBe(false);
    expect(parseManualItem({ ...base, title: 'א'.repeat(201) }).ok).toBe(false);
  });
});

describe('toLocalFields', () => {
  it('shows a stored instant as a Jerusalem date and time (for editing)', () => {
    expect(toLocalFields('2026-12-09T21:59:00.000Z')).toEqual({ date: '2026-12-09', time: '23:59' });
    expect(toLocalFields('2027-06-01T07:00:00.000Z')).toEqual({ date: '2027-06-01', time: '10:00' });
  });
});
