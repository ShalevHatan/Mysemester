import { describe, expect, it } from 'vitest';
import { scheduledSyncIsLate, type AttemptRow } from './sync-health';

const NOW = Date.parse('2026-12-08T12:00:00Z');
/** An ISO time `h` hours before NOW. */
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
/** A Moodle source tried an hour ago, unless overridden. */
const row = (over: Partial<AttemptRow>): AttemptRow => ({ kind: 'moodle', created_at: hoursAgo(100), last_attempt_at: hoursAgo(1), ...over });

describe('scheduledSyncIsLate', () => {
  it('is on time with no sources at all', () => {
    expect(scheduledSyncIsLate([], NOW)).toBe(false);
  });

  it('is on time while every source was tried within twice its pace', () => {
    expect(scheduledSyncIsLate([row({ last_attempt_at: hoursAgo(5.9) }), row({ kind: 'yedion', last_attempt_at: hoursAgo(11.9) })], NOW)).toBe(false);
  });

  it('is late when a Moodle source was not tried for over 6 hours, or a Yedion one for over 12', () => {
    expect(scheduledSyncIsLate([row({ last_attempt_at: hoursAgo(6.1) })], NOW)).toBe(true);
    expect(scheduledSyncIsLate([row({}), row({ kind: 'yedion', last_attempt_at: hoursAgo(12.1) })], NOW)).toBe(true);
  });

  it('a source never tried is late only once it is older than twice its pace', () => {
    expect(scheduledSyncIsLate([row({ last_attempt_at: null, created_at: hoursAgo(1) })], NOW)).toBe(false);
    expect(scheduledSyncIsLate([row({ last_attempt_at: null, created_at: hoursAgo(7) })], NOW)).toBe(true);
  });

  it('ignores a kind it does not know', () => {
    expect(scheduledSyncIsLate([row({ kind: 'canvas', last_attempt_at: hoursAgo(99) })], NOW)).toBe(false);
  });
});
