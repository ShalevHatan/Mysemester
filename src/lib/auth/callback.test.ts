import { describe, expect, it } from 'vitest';
import { resolveCallback } from './callback';

/** A query string as URLSearchParams. */
const params = (qs: string) => new URLSearchParams(qs);

describe('resolveCallback', () => {
  it('maps access_denied to its own error code', () => {
    expect(resolveCallback(params('error=access_denied&error_description=User+cancelled'))).toEqual({
      kind: 'error',
      code: 'access_denied',
    });
  });

  it('maps any other provider error to unknown', () => {
    expect(resolveCallback(params('error=server_error'))).toEqual({ kind: 'error', code: 'unknown' });
  });

  it('returns the code and next path for an exchange', () => {
    expect(resolveCallback(params('code=abc&next=/courses'))).toEqual({
      kind: 'exchange',
      authCode: 'abc',
      next: '/courses',
    });
  });

  it('falls back to / for an unsafe next', () => {
    expect(resolveCallback(params('code=abc&next=//evil.example'))).toEqual({
      kind: 'exchange',
      authCode: 'abc',
      next: '/',
    });
  });

  it('reports exchange_failed when there is neither code nor error', () => {
    expect(resolveCallback(params(''))).toEqual({ kind: 'error', code: 'exchange_failed' });
  });
});
