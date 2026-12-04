import { describe, expect, it } from 'vitest';
import { formatDue } from './format-due';

describe('formatDue', () => {
  it('formats winter time (UTC+2)', () => {
    expect(formatDue('2026-11-29T21:59:00Z')).toBe('ראשון 29.11, 23:59');
  });
  it('crosses midnight into the next local day', () => {
    expect(formatDue('2026-11-25T22:01:00Z')).toBe('חמישי 26.11, 00:01');
  });
  it('formats summer time (UTC+3)', () => {
    expect(formatDue('2027-04-01T20:59:00Z')).toBe('חמישי 1.4, 23:59');
  });
  it('leaves the hour out for an item due on the day with no hour', () => {
    expect(formatDue('2026-12-02T21:59:00Z', false)).toBe('רביעי 2.12');
  });
  it('zero-pads hours and minutes', () => {
    expect(formatDue('2026-12-02T05:05:00Z')).toBe('רביעי 2.12, 07:05');
  });
});
