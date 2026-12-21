/** Why a sign-in failed; the value travels in `?error=`. */
export type LoginErrorCode = 'access_denied' | 'exchange_failed' | 'invalid_credentials' | 'unknown';

const MESSAGES: Record<LoginErrorCode, string> = {
  access_denied: 'ההתחברות בוטלה. אפשר לנסות שוב.',
  exchange_failed: 'לא הצלחנו להשלים את ההתחברות. נסה שוב בעוד רגע.',
  invalid_credentials: 'המייל או הסיסמה שגויים.',
  unknown: 'משהו השתבש בהתחברות. נסה שוב, ואם זה חוזר, נסה דפדפן אחר.',
};

/** Maps a `?error=` value to Hebrew copy. Unrecognized non-empty values read as `unknown`. */
export function loginErrorMessage(code: string | null): string | null {
  if (!code) return null;
  return Object.hasOwn(MESSAGES, code) ? MESSAGES[code as LoginErrorCode] : MESSAGES.unknown;
}
