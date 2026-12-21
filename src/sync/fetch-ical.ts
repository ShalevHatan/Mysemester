import 'server-only';
import { validateMoodleUrl, validateYedionUrl } from '@/sync/source-url';

/** Why a download failed. A redirect is `auth_or_moved`: redirects are never followed. */
export type FetchIcalCode =
  | 'network'
  | 'timeout'
  | 'http_4xx'
  | 'http_5xx'
  | 'auth_or_moved'
  | 'too_large'
  | 'bad_content_type'
  | 'ssrf_reject';

export type FetchIcalResult = { ok: true; body: string } | { ok: false; code: FetchIcalCode };

/** The content types accepted as a calendar. */
export const MOODLE_MEDIA_TYPES = ['text/calendar'] as const;
// Cloud experiment: Yedion answers 200 text/calendar (Content-Disposition: attachment), no redirect.
export const YEDION_MEDIA_TYPES = ['text/calendar'] as const;

/** The limits, and a fetch that tests replace. Defaults: 10 seconds, 1 MB, Moodle's content types. */
export type FetchIcalOpts = {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  allowedMediaTypes?: readonly string[];
};

const fail = (code: FetchIcalCode): FetchIcalResult => ({ ok: false, code });

/**
 * Downloads a calendar export. The URL is checked again and rebuilt here, a redirect is refused,
 * and the body is cut off at `maxBytes`. Every failure comes back as a code; nothing is thrown.
 */
export async function fetchIcal(url: URL, opts: FetchIcalOpts = {}): Promise<FetchIcalResult> {
  const { fetchImpl = fetch, timeoutMs = 10_000, maxBytes = 1_000_000, allowedMediaTypes = MOODLE_MEDIA_TYPES } = opts;

  // Re-validate right before the request; the caller's earlier check is not trusted.
  const moodle = validateMoodleUrl(url.href);
  const checked = moodle.ok ? moodle : validateYedionUrl(url.href);
  if (!checked.ok) return fail('ssrf_reject');

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const aborted = new Promise<never>((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  });
  aborted.catch(() => {});

  try {
    const res = await fetchImpl(checked.url.href, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: { accept: 'text/calendar' },
      cache: 'no-store',
    });

    if (res.status >= 300 && res.status < 400) {
      void res.body?.cancel().catch(() => {});
      return fail('auth_or_moved');
    }
    if (res.status >= 400 && res.status < 500) {
      void res.body?.cancel().catch(() => {});
      return fail('http_4xx');
    }
    if (res.status >= 500 || res.status < 200 || res.status >= 300) {
      void res.body?.cancel().catch(() => {});
      return fail('http_5xx');
    }

    const mediaType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!allowedMediaTypes.includes(mediaType)) {
      void res.body?.cancel().catch(() => {});
      return fail('bad_content_type');
    }

    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
      void res.body?.cancel().catch(() => {});
      return fail('too_large');
    }

    if (!res.body) return { ok: true, body: '' };
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        // Content-Length is advisory; count real bytes and stop at the limit.
        const { done, value } = await Promise.race([reader.read(), aborted]);
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) {
          void reader.cancel().catch(() => {});
          return fail('too_large');
        }
        chunks.push(value);
      }
    } catch (e) {
      void reader.cancel().catch(() => {});
      throw e;
    }
    const body = new TextDecoder('utf-8').decode(Buffer.concat(chunks));
    return { ok: true, body };
  } catch {
    return fail(timedOut ? 'timeout' : 'network');
  } finally {
    clearTimeout(timer);
  }
}
