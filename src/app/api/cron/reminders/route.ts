import { timingSafeEqual } from 'node:crypto';
import webpush from 'web-push';
import { logEvent } from '@/server/log';
import { createAdminClient } from '@/server/supabase/admin';
import { deliverReminders, type SendPush } from './deliver';

export const maxDuration = 300;

/** Whether the Authorization header is `Bearer <CRON_SECRET>`, compared in constant time. With no secret set, nobody gets in. */
function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const sendWithWebPush: SendPush = async (sub, payload) => {
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
      TTL: 60 * 60 * 12,
      urgency: 'normal',
      // A push service that hangs must not use up the run for everyone else.
      timeout: 10_000,
    });
    return 'ok';
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? 'gone' : 'failed';
  }
};

/** Scheduled delivery of reminders as Web Push. Answers with numbers only. */
export async function POST(request: Request): Promise<Response> {
  if (!authorized(request.headers.get('authorization'))) return new Response(null, { status: 401 });
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    logEvent('cron.reminders', { status: 'error', code: 'vapid_missing' });
    return Response.json({ error: 'not configured' }, { status: 503 });
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  try {
    const started = Date.now();
    // Start at a random user and stop starting new ones well before maxDuration, so a long run still
    // logs and nobody is always last in line.
    const tally = await deliverReminders(createAdminClient(), started, sendWithWebPush, {
      startAt: Math.floor(Math.random() * 1_000_000),
      stopAt: started + 240_000,
    });
    logEvent('cron.reminders', { status: 'success', success: tally.sent, errors: tally.failed, skipped: tally.skipped + tally.deferred });
    return Response.json(tally);
  } catch {
    logEvent('cron.reminders', { status: 'error', code: 'deliver' });
    return Response.json({ error: 1 }, { status: 500 });
  }
}
