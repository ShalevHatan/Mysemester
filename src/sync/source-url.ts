import 'server-only';

/** The only hosts a calendar link may point at: the server fetches nothing else. */
export const MOODLE_HOSTS = ['moodle27.braude.ac.il'] as const;
export const YEDION_HOSTS = ['info.braude.ac.il'] as const;
const YEDION_PATH = '/yedion/fireflyweb.aspx';
const ALLOWED_PATH = '/calendar/export_execute.php';
const REQUIRED_PARAMS = ['userid', 'authtoken', 'preset_what', 'preset_time'] as const;

/** The two sources a student connects. */
export type SourceKind = 'moodle' | 'yedion';

/** The link rebuilt in its canonical form, or why it was refused. */
export type SourceUrlResult =
  | { ok: true; url: URL; host: string }
  | {
      ok: false;
      reason: 'invalid' | 'not_https' | 'host_not_allowed' | 'path_not_allowed' | 'missing_params';
    };

/** Accepts only Moodle's calendar export link on an allowed host, and returns it rebuilt with just its four parameters. */
export function validateMoodleUrl(raw: string): SourceUrlResult {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'not_https' };
  // Userinfo is how `https://allowed@evil.com` tricks are built.
  if (url.username || url.password) return { ok: false, reason: 'invalid' };
  // URL drops a default :443, so any remaining port is non-default.
  if (url.port) return { ok: false, reason: 'invalid' };
  const host = url.hostname.toLowerCase();
  if (!(MOODLE_HOSTS as readonly string[]).includes(host)) {
    return { ok: false, reason: 'host_not_allowed' };
  }
  if (url.pathname !== ALLOWED_PATH) return { ok: false, reason: 'path_not_allowed' };
  const canonical = new URL(`https://${host}${ALLOWED_PATH}`);
  for (const p of REQUIRED_PARAMS) {
    const values = url.searchParams.getAll(p);
    // Two values make "which one Moodle reads" ambiguous; refuse rather than guess.
    if (values.length > 1) return { ok: false, reason: 'invalid' };
    if (!values[0]) return { ok: false, reason: 'missing_params' };
    canonical.searchParams.set(p, values[0]);
  }
  // Rebuilt from scratch: only the four params, no extras, no fragment.
  return { ok: true, url: canonical, host };
}

/** Accepts only the Yedion's calendar link (prgname=PublicHours) on an allowed host, rebuilt with just its four parameters. */
export function validateYedionUrl(raw: string): SourceUrlResult {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, reason: 'invalid' };
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'not_https' };
  if (url.username || url.password) return { ok: false, reason: 'invalid' };
  if (url.port) return { ok: false, reason: 'invalid' };
  const host = url.hostname.toLowerCase();
  if (!(YEDION_HOSTS as readonly string[]).includes(host)) {
    return { ok: false, reason: 'host_not_allowed' };
  }
  if (url.pathname !== YEDION_PATH) return { ok: false, reason: 'path_not_allowed' };

  const single = (name: string): string | undefined | 'dup' => {
    const values = url.searchParams.getAll(name);
    if (values.length > 1) return 'dup';
    return values[0];
  };
  const prgname = single('prgname');
  const id = single('Google_InnerID');
  const token = single('Google_Token');
  const population = single('Google_Population');
  if (prgname === 'dup' || id === 'dup' || token === 'dup' || population === 'dup') {
    return { ok: false, reason: 'invalid' };
  }
  if (prgname !== 'PublicHours') return { ok: false, reason: 'path_not_allowed' };
  if (!id || !/^\d+$/.test(id) || !token) return { ok: false, reason: 'missing_params' };
  // The real link ends with Google_Population=S (one letter, seen 2026-12-01); without it the
  // Yedion answers 200 text/html "קוד שגוי" instead of the calendar.
  if (!population || !/^[A-Z]$/.test(population)) return { ok: false, reason: 'missing_params' };

  // Rebuilt from scratch: only the four params, no extras, no fragment.
  const canonical = new URL(`https://${host}${YEDION_PATH}`);
  canonical.searchParams.set('prgname', 'PublicHours');
  canonical.searchParams.set('Google_InnerID', id);
  canonical.searchParams.set('Google_Token', token);
  canonical.searchParams.set('Google_Population', population);
  return { ok: true, url: canonical, host };
}

/** The check that fits the kind of source. */
export function validateSourceUrl(kind: SourceKind, raw: string): SourceUrlResult {
  return kind === 'yedion' ? validateYedionUrl(raw) : validateMoodleUrl(raw);
}
