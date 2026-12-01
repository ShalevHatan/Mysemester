import type { LoginErrorCode } from './messages';
import { safeRedirectPath } from './redirect';

export type CallbackResolution =
  | { kind: 'error'; code: LoginErrorCode }
  | { kind: 'exchange'; authCode: string; next: string };

export function resolveCallback(params: URLSearchParams): CallbackResolution {
  const error = params.get('error');
  if (error) {
    return { kind: 'error', code: error === 'access_denied' ? 'access_denied' : 'unknown' };
  }
  const authCode = params.get('code');
  if (!authCode) return { kind: 'error', code: 'exchange_failed' };
  return { kind: 'exchange', authCode, next: safeRedirectPath(params.get('next')) };
}
