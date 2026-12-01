import { describe, expect, it } from 'vitest';
import { connectionLabel } from './source-status';

describe('connectionLabel', () => {
  it('is "מחובר" after a success', () => {
    expect(connectionLabel({ status: 'active', lastSuccessAt: '2026-12-01T10:00:00Z', lastErrorCode: null })).toBe('מחובר');
  });
  it('stays "מחובר" when a later attempt failed but an earlier one succeeded', () => {
    expect(connectionLabel({ status: 'active', lastSuccessAt: '2026-12-01T10:00:00Z', lastErrorCode: 'network' })).toBe(
      'מחובר',
    );
  });
  it('is "החיבור נכשל" when no sync ever succeeded and the last attempt failed', () => {
    expect(connectionLabel({ status: 'active', lastSuccessAt: null, lastErrorCode: 'auth_or_moved' })).toBe('החיבור נכשל');
  });
  it('is "החיבור נכשל" when the source is in error', () => {
    expect(connectionLabel({ status: 'error', lastSuccessAt: '2026-12-01T10:00:00Z', lastErrorCode: 'http_5xx' })).toBe(
      'החיבור נכשל',
    );
  });
  it('is "עדיין לא סונכרן" before the first successful sync, with no error', () => {
    expect(connectionLabel({ status: 'active', lastSuccessAt: null, lastErrorCode: null })).toBe('עדיין לא סונכרן');
  });
});
