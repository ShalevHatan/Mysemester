// No Vitest imports on purpose: Playwright specs load this file too.
// It also avoids src/server/** (the `server-only` package throws outside React Server Components),
// so the sealing below mirrors src/server/crypto/secret-box.ts; the integration test checks the two agree.
import { createCipheriv, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { normalizeCourseName } from '@/domain/course-name';
import { mapMoodleCalendar } from '@/ical/moodle';
import type { Database, Json } from '@/lib/supabase/database.types';
import { courseColor } from '@/sync/course-color';

export const SEED_HOST = 'moodle27.braude.ac.il';
// A syntactically valid but fake export link: the host is allowed, the token is not real.
export const SEED_URL = `https://${SEED_HOST}/calendar/export_execute.php?userid=1&authtoken=seedtoken0000&preset_what=all&preset_time=recentupcoming`;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}. Run: npx supabase start && npm run db:env`);
  return value;
}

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
