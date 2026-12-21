import type { SupabaseClient } from '@supabase/supabase-js';
import { activeReminders } from '@/domain/reminders';
import { isPushServiceUrl } from '@/lib/push/endpoint';
import type { Database } from '@/lib/supabase/database.types';
import { loadReminderInput } from '@/server/reminders/load';

/** A device that asked for pushes, as stored: its Web Push endpoint and keys. */
export type PushSubscriptionRow = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string };
/** What one push shows, and the page a tap opens. */
export type PushPayload = { title: string; body: string; url: string; tag: string };
/** Sends one push; resolves to 'ok', 'gone' (the subscription expired: 404/410) or 'failed'. */
export type SendPush = (sub: PushSubscriptionRow, payload: PushPayload) => Promise<'ok' | 'gone' | 'failed'>;

/** The counts a delivery run reports. `deferred`: users left for the next run (see `stopAt`). */
export type DeliveryTally = { users: number; sent: number; gone: number; failed: number; skipped: number; deferred: number };

/** How a run is bounded in time. */
export type DeliveryOptions = {
  /** Where in the user list this run starts, so a slow run does not always leave the same users out. */
  startAt?: number;
  /** Clock time (ms) after which no new user is started; the rest wait for the next run. */
  stopAt?: number;
};

/**
 * Pushes every active reminder once per device: the delivery row (unique per delivery key and
 * subscription) is claimed before sending, so a repeated or concurrent run never sends twice. A
 * failed send gives the claim back for the next run; an expired subscription is marked and skipped.
 * Reminders are recomputed here, right before sending (still open, past due, not snoozed).
 */
export async function deliverReminders(
  db: SupabaseClient<Database>,
  now: number,
  send: SendPush,
  { startAt = 0, stopAt = Infinity }: DeliveryOptions = {},
): Promise<DeliveryTally> {
  const tally: DeliveryTally = { users: 0, sent: 0, gone: 0, failed: 0, skipped: 0, deferred: 0 };
  const subs = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth').is('expired_at', null);
  if (subs.error) throw new Error('load subscriptions');
  const byUser = new Map<string, PushSubscriptionRow[]>();
  for (const s of subs.data) {
    // Checked again right before sending: a stored endpoint is still input from a client.
    if (!isPushServiceUrl(s.endpoint)) {
      tally.skipped++;
      continue;
    }
    byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
  }

  const users = [...byUser];
  const first = users.length ? ((startAt % users.length) + users.length) % users.length : 0;
  const ordered = [...users.slice(first), ...users.slice(0, first)];

  for (const [index, [userId, devices]] of ordered.entries()) {
    if (Date.now() > stopAt) {
      tally.deferred = ordered.length - index;
      break;
    }
    tally.users++;
    // One user's data must never stop the run for the users after them.
    try {
      await deliverToUser(db, now, send, userId, devices, tally);
    } catch {
      tally.failed++;
    }
  }
  return tally;
}

/**
 * One user's reminders to each of their devices: claim the delivery, send, and on a failed send
 * give the claim back. The push itself names no course and no item: it only says something needs
 * attention, and a tap opens the course's tasks.
 */
async function deliverToUser(
  db: SupabaseClient<Database>,
  now: number,
  send: SendPush,
  userId: string,
  devices: PushSubscriptionRow[],
  tally: DeliveryTally,
): Promise<void> {
  const input = await loadReminderInput(db, userId);
  if (!input) {
    tally.failed++;
    return;
  }
  // Devices whose subscription expired during this run. The list itself is never changed while
  // it is being walked: removing an entry would make the loop skip the device after it.
  const expired = new Set<string>();
  for (const reminder of activeReminders(input, now)) {
    for (const device of devices) {
      if (expired.has(device.id)) continue;
      const claim = await db
        .from('push_deliveries')
        .insert({ user_id: userId, delivery_key: reminder.deliveryKey, subscription_id: device.id })
        .select('id')
        .maybeSingle();
      if (claim.error || !claim.data) {
        // Already delivered to this device (unique conflict), or not claimable now.
        tally.skipped++;
        continue;
      }
      const result = await send(device, {
        title: 'הסמסטר שלי',
        body: 'יש פריט לימודים שדורש תשומת לב',
        url: `/courses/${reminder.courseId}#tasks`,
        tag: reminder.key,
      });
      if (result === 'ok') {
        tally.sent++;
        await db.from('push_subscriptions').update({ last_success_at: new Date(now).toISOString() }).eq('id', device.id);
      } else {
        await db.from('push_deliveries').delete().eq('id', claim.data.id);
        if (result === 'gone') {
          tally.gone++;
          await db.from('push_subscriptions').update({ expired_at: new Date(now).toISOString() }).eq('id', device.id);
          expired.add(device.id);
        } else tally.failed++;
      }
    }
  }
}
