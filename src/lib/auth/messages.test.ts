import { describe, expect, it } from 'vitest';
import { loginErrorMessage } from './messages';

describe('loginErrorMessage', () => {
  it('returns null when there is no error', () => {
    expect(loginErrorMessage(null)).toBeNull();
  });

  it('returns the Hebrew cancel message for access_denied', () => {
    expect(loginErrorMessage('access_denied')).toBe('ההתחברות בוטלה. אפשר לנסות שוב.');
  });
});
