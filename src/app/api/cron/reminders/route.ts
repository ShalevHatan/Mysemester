import { timingSafeEqual } from 'node:crypto';
import webpush from 'web-push';
import { logEvent } from '@/server/log';
import { createAdminClient } from '@/server/supabase/admin';
import { deliverReminders, type SendPush } from './deliver';

export const maxDuration = 300;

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
    const tally = await deliverReminders(createAdminClient(), Date.now(), sendWithWebPush);
    logEvent('cron.reminders', { status: 'success', success: tally.sent, errors: tally.failed, skipped: tally.skipped });
    return Response.json(tally);
  } catch {
    logEvent('cron.reminders', { status: 'error', code: 'deliver' });
    return Response.json({ error: 1 }, { status: 500 });
  }
}
