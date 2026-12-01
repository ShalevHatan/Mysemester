import { describe, expect, it } from 'vitest';
import { daysBetween, jerusalemDay, weekStart } from './jerusalem-day';

describe('jerusalemDay', () => {
  it('rolls over at Jerusalem midnight (winter, UTC+2)', () => {
    expect(jerusalemDay('2026-12-01T21:59:59Z')).toBe('2026-12-01');
    expect(jerusalemDay('2026-12-01T22:00:00Z')).toBe('2026-12-02');
  });
  it('23:59 local is still the same day', () => {
    expect(jerusalemDay('2026-12-02T21:59:00Z')).toBe('2026-12-02');
  });
  it('accepts a Date', () => {
    expect(jerusalemDay(new Date('2026-12-01T22:30:00Z'))).toBe('2026-12-02');
  });
  it('rolls over at Jerusalem midnight in summer (UTC+3)', () => {
    expect(jerusalemDay('2026-07-01T20:59:59Z')).toBe('2026-07-01');
    expect(jerusalemDay('2026-07-01T21:00:00Z')).toBe('2026-07-02');
  });
  it('handles DST start (27.3.2026: 02:00 -> 03:00)', () => {
    expect(jerusalemDay('2026-03-26T22:00:00Z')).toBe('2026-03-27');
    expect(jerusalemDay('2026-03-27T20:59:59Z')).toBe('2026-03-27');
    expect(jerusalemDay('2026-03-27T21:00:00Z')).toBe('2026-03-28');
  });
  it('handles DST end (25.10.2026: 02:00 -> 01:00)', () => {
    expect(jerusalemDay('2026-10-24T21:00:00Z')).toBe('2026-10-25');
    expect(jerusalemDay('2026-10-25T21:59:59Z')).toBe('2026-10-25');
    expect(jerusalemDay('2026-10-25T22:00:00Z')).toBe('2026-10-26');
  });
});

describe('weekStart', () => {
  it('is the Sunday of the week', () => {
    expect(weekStart('2026-12-02')).toBe('2026-11-29'); // Wednesday
    expect(weekStart('2026-11-29')).toBe('2026-11-29'); // Sunday
    expect(weekStart('2026-12-05')).toBe('2026-11-29'); // Saturday
    expect(weekStart('2026-12-06')).toBe('2026-12-06'); // next Sunday
  });
  it('crosses a year boundary', () => {
    expect(weekStart('2026-01-01')).toBe('2025-12-28');
  });
});

describe('daysBetween', () => {
  it('counts calendar days', () => {
    expect(daysBetween('2026-12-01', '2026-12-01')).toBe(0);
    expect(daysBetween('2026-12-01', '2026-12-04')).toBe(3);
    expect(daysBetween('2026-12-04', '2026-12-01')).toBe(-3);
  });
  it('is exact across DST changes', () => {
    expect(daysBetween('2026-03-26', '2026-03-28')).toBe(2);
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(daysBetween('2026-03-27', '2026-10-25')).toBe(212);
  });
});
