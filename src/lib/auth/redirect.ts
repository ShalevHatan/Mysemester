/**
 * Accepts only same-origin absolute paths. Anything else (protocol-relative,
 * absolute URLs, backslash tricks, control characters that browsers strip)
 * falls back to the home page.
 */
export function safeRedirectPath(next: string | null | undefined): string {
  if (!next) return '/';
  if (!next.startsWith('/') || next.startsWith('//')) return '/';
  if (next.includes('\\') || /[\u0000-\u001f\u007f]/.test(next)) return '/';
  return next;
}
