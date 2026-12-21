import { describe, expect, it } from 'vitest';
import { isEmptyExport, sourceHealth, SYNC_EVERY_MS, type SourceRow } from './source-health';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const HOUR_MS = 60 * 60 * 1000;

/** A source row with defaults; each test overrides what it is about. */
const row = (over: Partial<SourceRow> = {}): SourceRow => ({
  created_at: '2026-11-01T08:00:00Z',
  status: 'active',
  last_success_at: '2026-12-01T11:00:00Z',
  last_error_code: null,
  ...over,
});
/** A source whose last success was at `at`, with an error code when one is given. */
const synced = (at: string | null, code: string | null = null) => row({ last_success_at: at, last_error_code: code });

describe('sourceHealth', () => {
  it('says when the source was connected, when it last synced and the last error', () => {
    const health = sourceHealth('moodle', row({ last_error_code: 'network' }), NOW);
    expect(health.connectedAt).toBe('2026-11-01T08:00:00Z');
    expect(health.lastSuccessAt).toBe('2026-12-01T11:00:00Z');
    expect(health.lastErrorCode).toBe('network');
  });

  describe('synced', () => {
    it('is true once a sync succeeded', () => {
      expect(sourceHealth('moodle', row(), NOW).synced).toBe(true);
    });
    it('is false before the first success', () => {
      expect(sourceHealth('moodle', synced(null), NOW).synced).toBe(false);
    });
  });

  describe('stale', () => {
    it('is stale with no success yet', () => {
      expect(sourceHealth('moodle', synced(null), NOW).stale).toBe(true);
      expect(sourceHealth('yedion', synced(null), NOW).stale).toBe(true);
    });
    it('is stale when the last attempt failed', () => {
      expect(sourceHealth('moodle', synced('2026-12-01T11:59:00Z', 'network'), NOW).stale).toBe(true);
      expect(sourceHealth('yedion', synced('2026-12-01T11:59:00Z', 'network'), NOW).stale).toBe(true);
    });
    it('Moodle is stale after 6 hours', () => {
      expect(sourceHealth('moodle', synced('2026-12-01T05:59:00Z'), NOW).stale).toBe(true);
    });
    it('Moodle is fresh within 6 hours of a success', () => {
      expect(sourceHealth('moodle', synced('2026-12-01T06:01:00Z'), NOW).stale).toBe(false);
    });
    it('the Yedion is fresh at 7 hours and within 12', () => {
      expect(sourceHealth('yedion', synced('2026-12-01T05:00:00Z'), NOW).stale).toBe(false);
      expect(sourceHealth('yedion', synced('2026-12-01T00:01:00Z'), NOW).stale).toBe(false);
    });
    it('the Yedion is stale after 12 hours', () => {
      expect(sourceHealth('yedion', synced('2026-11-30T23:59:00Z'), NOW).stale).toBe(true);
    });
  });

  describe('accessLost', () => {
    it.each(['auth_or_moved', 'bad_content_type', 'decrypt', 'no_secret', 'invalid_url', 'http_4xx'])(
      'is true for %s: only a new link fixes it',
      (code) => {
        expect(sourceHealth('moodle', row({ last_error_code: code }), NOW).accessLost).toBe(true);
      },
    );
    it.each(['timeout', 'network', 'http_5xx', null])('is false for %s', (code) => {
      expect(sourceHealth('moodle', row({ last_error_code: code }), NOW).accessLost).toBe(false);
    });
  });

  describe('label', () => {
    it('is "מחובר" after a success', () => {
      expect(sourceHealth('moodle', synced('2026-12-01T10:00:00Z'), NOW).label).toBe('מחובר');
    });
    it('stays "מחובר" when a later attempt failed but an earlier one succeeded', () => {
      expect(sourceHealth('moodle', synced('2026-12-01T10:00:00Z', 'network'), NOW).label).toBe('מחובר');
    });
    it('is "החיבור נכשל" when no sync ever succeeded and the last attempt failed', () => {
      expect(sourceHealth('moodle', synced(null, 'auth_or_moved'), NOW).label).toBe('החיבור נכשל');
    });
    it('is "החיבור נכשל" when the source is in error', () => {
      const inError = row({ status: 'error', last_success_at: '2026-12-01T10:00:00Z', last_error_code: 'http_5xx' });
      expect(sourceHealth('moodle', inError, NOW).label).toBe('החיבור נכשל');
    });
    it('is "עדיין לא סונכרן" before the first successful sync, with no error', () => {
      expect(sourceHealth('moodle', synced(null), NOW).label).toBe('עדיין לא סונכרן');
    });
  });
});

describe('SYNC_EVERY_MS: how often each kind is synced', () => {
  it('is 3 hours for Moodle and 6 for the Yedion', () => {
    expect(SYNC_EVERY_MS).toEqual({ moodle: 3 * HOUR_MS, yedion: 6 * HOUR_MS });
  });

  it.each(['moodle', 'yedion'] as const)('%s turns stale right after twice its pace', (kind) => {
    const ago = (ms: number) => synced(new Date(NOW - ms).toISOString());
    expect(sourceHealth(kind, ago(2 * SYNC_EVERY_MS[kind]), NOW).stale).toBe(false);
    expect(sourceHealth(kind, ago(2 * SYNC_EVERY_MS[kind] + 1), NOW).stale).toBe(true);
  });
});

describe('isEmptyExport (counts of the latest successful run)', () => {
  it('is true when the export had no items', () => {
    expect(isEmptyExport({ added: 0, seen: 0 })).toBe(true);
  });
  it('is false when the export had items, even if none were new', () => {
    expect(isEmptyExport({ added: 0, updated: 0, seen: 8 })).toBe(false);
  });
  it('is false with no successful run or no seen count', () => {
    expect(isEmptyExport(null)).toBe(false);
    expect(isEmptyExport(undefined)).toBe(false);
    expect(isEmptyExport({ added: 0 })).toBe(false);
    expect(isEmptyExport([])).toBe(false);
  });
});
