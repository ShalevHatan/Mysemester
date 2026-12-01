import { describe, expect, it } from 'vitest';
import { isStale } from './freshness';

const NOW = Date.parse('2026-12-01T12:00:00Z');

describe('isStale', () => {
  it('is stale with no success yet', () => {
    expect(isStale(null, null, NOW)).toBe(true);
    expect(isStale(null, null, NOW, 'yedion')).toBe(true);
  });
  it('is stale when the last attempt failed', () => {
    expect(isStale('2026-12-01T11:59:00Z', 'network', NOW)).toBe(true);
    expect(isStale('2026-12-01T11:59:00Z', 'network', NOW, 'yedion')).toBe(true);
  });
  it('Moodle (the default) is stale after 6 hours', () => {
    expect(isStale('2026-12-01T05:59:00Z', null, NOW)).toBe(true);
    expect(isStale('2026-12-01T05:59:00Z', null, NOW, 'moodle')).toBe(true);
  });
  it('Moodle is fresh within 6 hours of a success', () => {
    expect(isStale('2026-12-01T06:01:00Z', null, NOW)).toBe(false);
  });
  it('the Yedion is fresh at 7 hours and within 12', () => {
    expect(isStale('2026-12-01T05:00:00Z', null, NOW, 'yedion')).toBe(false);
    expect(isStale('2026-12-01T00:01:00Z', null, NOW, 'yedion')).toBe(false);
  });
  it('the Yedion is stale after 12 hours', () => {
    expect(isStale('2026-11-30T23:59:00Z', null, NOW, 'yedion')).toBe(true);
  });
});
