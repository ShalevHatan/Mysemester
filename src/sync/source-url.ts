import 'server-only';

export const MOODLE_HOSTS = ['moodle27.braude.ac.il'] as const;
const ALLOWED_PATH = '/calendar/export_execute.php';
const REQUIRED_PARAMS = ['userid', 'authtoken', 'preset_what', 'preset_time'] as const;

export type MoodleUrlResult =
  | { ok: true; url: URL; host: string }
  | {
      ok: false;
      reason: 'invalid' | 'not_https' | 'host_not_allowed' | 'path_not_allowed' | 'missing_params';
    };

export function validateMoodleUrl(raw: string): MoodleUrlResult {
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
