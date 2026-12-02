// The only hosts the server will ever POST a push to: the browsers' own push services.
// A subscription endpoint comes from the client, so anything else would let a user aim the
// delivery job at a host of their choice. The same list is a CHECK on push_subscriptions.
const HOSTS = new Set(['fcm.googleapis.com', 'updates.push.services.mozilla.com']);
const HOST_SUFFIXES = ['.push.apple.com', '.notify.windows.com'];
const MAX_LENGTH = 2000;

/** https, default port, no credentials, and a known push service host. */
export function isPushServiceUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return false;
  return HOSTS.has(url.hostname) || HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix));
}
