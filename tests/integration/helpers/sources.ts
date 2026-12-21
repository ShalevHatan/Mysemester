// No Vitest imports on purpose: Playwright specs load this file too.
// It also avoids src/server/** (the `server-only` package throws outside React Server Components),
// so the sealing below mirrors src/server/crypto/secret-box.ts; the integration test checks the two agree.
import { createCipheriv, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { normalizeCourseName } from '@/domain/course-name';
import { mapMoodleCalendar } from '@/ical/moodle';
import { mapYedionCalendar, type YedionPayload } from '@/ical/yedion';
import type { Database, Json } from '@/lib/supabase/database.types';
import { courseColor } from '@/sync/course-color';

export const SEED_HOST = 'moodle27.braude.ac.il';
// A syntactically valid but fake export link: the host is allowed, the token is not real.
export const SEED_URL = `https://${SEED_HOST}/calendar/export_execute.php?userid=1&authtoken=seedtoken0000&preset_what=all&preset_time=recentupcoming`;

export const YEDION_SEED_HOST = 'info.braude.ac.il';
// Fake Yedion link: allowed host and shape, made-up id and token.
export const YEDION_SEED_URL = `https://${YEDION_SEED_HOST}/yedion/fireflyweb.aspx?prgname=PublicHours&Google_InnerID=1&Google_Token=seedyedion0000&Google_Population=S`;
/** The day the Yedion fixture was exported: its dates are moved so this day becomes today. */
const YEDION_FIXTURE_DAY = Date.parse('2026-12-01T00:00:00Z');
const DAY_MS = 24 * 60 * 60 * 1000;

/** The variable, or an error that says how to start the test stack. */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Run: npm run db:test:start && npm run db:test:env`);
  return value;
}

/** Seals a link the way the app does (AES-256-GCM, bound to `aad`), so the sync can open it. */
function seal(plain: string, aad: string) {
  const key = Buffer.from(requireEnv('ICAL_TOKEN_KEY'), 'base64');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    auth_tag: cipher.getAuthTag().toString('base64'),
    key_version: 1,
  };
}

/** Creates (or reuses, so retries are safe) a connected Moodle source for `userId` and loads the fixture through apply_moodle_sync, all as admin. */
export async function seedMoodleSource(userId: string): Promise<{ sourceId: string }> {
  const admin = createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('SUPABASE_SECRET_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const src = await admin
    .from('calendar_sources')
    .upsert({ user_id: userId, kind: 'moodle', url_host: SEED_HOST }, { onConflict: 'user_id,kind,url_host' })
    .select('id')
    .single();
  if (src.error || !src.data) throw new Error(`seed source failed: ${src.error?.message}`);
  const sourceId = src.data.id;

  const secret = await admin
    .from('calendar_source_secrets')
    .upsert({ source_id: sourceId, user_id: userId, ...seal(SEED_URL, `${userId}:${sourceId}`) }, { onConflict: 'source_id' });
  if (secret.error) throw new Error(`seed secret failed: ${secret.error.message}`);

  const mapped = mapMoodleCalendar(readFileSync('fixtures/moodle/2026-11-29.ics', 'utf8'));
  // Same item shape as runSourceSync sends.
  const items = mapped.items.map((i) => ({
    ...i,
    course: { ...i.course, nameKey: normalizeCourseName(i.course.name), color: courseColor(i.course.code) },
  }));
  const applied = await admin.rpc('apply_moodle_sync', {
    p_source_id: sourceId,
    p_items: items as unknown as Json,
    p_skipped: mapped.skipped,
  });
  if (applied.error) throw new Error(`seed apply failed: ${applied.error.message}`);

  const now = new Date().toISOString();
  await admin.from('calendar_sources').update({ last_attempt_at: now, last_success_at: now }).eq('id', sourceId);
  await admin.from('sync_runs').insert({
    user_id: userId,
    source_id: sourceId,
    finished_at: now,
    outcome: 'success',
    counts: (applied.data ?? {}) as { [key: string]: Json },
  });
  return { sourceId };
}

/** A Moodle source whose first sync failed (no success yet), with no assignments. As admin. */
export async function seedFailedMoodleSource(userId: string): Promise<{ sourceId: string }> {
  const admin = createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('SUPABASE_SECRET_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const now = new Date().toISOString();
  const src = await admin
    .from('calendar_sources')
    .upsert(
      {
        user_id: userId,
        kind: 'moodle',
        url_host: SEED_HOST,
        last_attempt_at: now,
        last_success_at: null,
        last_error_code: 'auth_or_moved',
        consecutive_failures: 1,
      },
      { onConflict: 'user_id,kind,url_host' },
    )
    .select('id')
    .single();
  if (src.error || !src.data) throw new Error(`seed failed source failed: ${src.error?.message}`);
  return { sourceId: src.data.id };
}

/** Moves every date in the payload by whole days, so the fixture's export day lands on `now`'s day. */
function shiftYedion(p: YedionPayload, now: Date): YedionPayload {
  const days = Math.round((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - YEDION_FIXTURE_DAY) / DAY_MS);
  const at = (iso: string) => new Date(Date.parse(iso) + days * DAY_MS).toISOString();
  const day = (d: string) => at(`${d}T00:00:00Z`).slice(0, 10);
  return {
    ...p,
    sessions: p.sessions.map((s) => ({ ...s, startsAt: at(s.startsAt), endsAt: at(s.endsAt) })),
    exams: p.exams.map((e) => ({ ...e, startsAt: at(e.startsAt), endsAt: at(e.endsAt) })),
    markers: p.markers.map((m) => ({ ...m, startsAt: at(m.startsAt), endsAt: at(m.endsAt) })),
    terms: p.terms.map((t) => ({ ...t, startsOn: day(t.startsOn), endsOn: day(t.endsOn) })),
  };
}

/**
 * Creates (or reuses) a connected Yedion source for `userId` and loads the Yedion fixture
 * through apply_yedion_sync, as admin, with its dates moved relative to `now`. Seed Moodle
 * first to get the cross-source matches the real sync would make.
 */
export async function seedYedionSource(userId: string, now: Date = new Date()): Promise<{ sourceId: string }> {
  const admin = createClient<Database>(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv('SUPABASE_SECRET_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const src = await admin
    .from('calendar_sources')
    .upsert({ user_id: userId, kind: 'yedion', url_host: YEDION_SEED_HOST }, { onConflict: 'user_id,kind,url_host' })
    .select('id')
    .single();
  if (src.error || !src.data) throw new Error(`seed yedion source failed: ${src.error?.message}`);
  const sourceId = src.data.id;

  const secret = await admin
    .from('calendar_source_secrets')
    .upsert(
      { source_id: sourceId, user_id: userId, ...seal(YEDION_SEED_URL, `${userId}:${sourceId}`) },
      { onConflict: 'source_id' },
    );
  if (secret.error) throw new Error(`seed yedion secret failed: ${secret.error.message}`);

  const mapped = shiftYedion(mapYedionCalendar(readFileSync('fixtures/yedion/2026-12-01.ics', 'utf8')), now);
  // Same payload shape as runSourceSync sends.
  const courses = new Map<string, { nameKey: string; name: string; color: string }>();
  for (const { course } of [...mapped.sessions, ...mapped.exams]) {
    if (!courses.has(course.nameKey)) courses.set(course.nameKey, { ...course, color: courseColor(`y:${course.nameKey}`) });
  }
  const { skipped, ...rest } = mapped;
  const applied = await admin.rpc('apply_yedion_sync', {
    p_source_id: sourceId,
    p_payload: { ...rest, courses: [...courses.values()] } as unknown as Json,
    p_skipped: skipped,
  });
  if (applied.error) throw new Error(`seed yedion apply failed: ${applied.error.message}`);

  const at = now.toISOString();
  await admin.from('calendar_sources').update({ last_attempt_at: at, last_success_at: at }).eq('id', sourceId);
  await admin.from('sync_runs').insert({
    user_id: userId,
    source_id: sourceId,
    finished_at: at,
    outcome: 'success',
    counts: (applied.data ?? {}) as { [key: string]: Json },
  });
  return { sourceId };
}
