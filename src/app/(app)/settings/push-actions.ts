'use server';

import { revalidatePath } from 'next/cache';
import { isPushServiceUrl } from '@/lib/push/endpoint';
import { requireUser } from '@/server/auth/require-user';
import { createSupabaseServerClient } from '@/server/supabase/server';
import { failure, refuse, studentWrite, type WriteResult } from '@/server/write/student-write';

const B64URL = /^[A-Za-z0-9_-]+=*$/;
/** A base64url text, the form a push key comes in. */
const isKey = (v: unknown): v is string => typeof v === 'string' && B64URL.test(v);

/** The notifications page shows the subscribed devices. */
function refresh() {
  revalidatePath('/settings/notifications');
}

/** Saves this device's push subscription (the keys are never read back by the app). */
export async function saveSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<WriteResult> {
  return studentWrite({
    event: 'push.subscribe',
    input: (user) => {
      // A demo account gets no push notifications.
      if (user.isDemo) return refuse();
      const endpoint = sub?.endpoint;
      const p256dh = sub?.keys?.p256dh;
      const auth = sub?.keys?.auth;
      return isPushServiceUrl(endpoint) && isKey(p256dh) && isKey(auth) ? { endpoint, p256dh, auth } : refuse();
    },
    // The same device subscribing again is already saved.
    write: async ({ supabase }, row) => failure(await supabase.from('push_subscriptions').insert(row), { repeatOk: true, dbCode: true }),
    refresh,
  });
}

/** Removes this device's subscription (turning push off here, or signing out). */
export async function deleteSubscription(endpoint: string): Promise<WriteResult> {
  return studentWrite({
    event: 'push.unsubscribe',
    input: () => (isPushServiceUrl(endpoint) ? endpoint : refuse()),
    write: async ({ supabase }, url) => failure(await supabase.from('push_subscriptions').delete().eq('endpoint', url), { dbCode: true }),
    refresh,
  });
}

/**
 * Whether this browser's subscription belongs to the signed-in user. On a shared browser it can be the
 * previous user's: then this user does not get those notifications, and must not be told they are on.
 */
export async function isMySubscription(endpoint: string): Promise<boolean> {
  await requireUser();
  if (!isPushServiceUrl(endpoint)) return false;
  const supabase = await createSupabaseServerClient();
  // RLS shows only the user's own rows.
  const { data, error } = await supabase.from('push_subscriptions').select('id').eq('endpoint', endpoint).maybeSingle();
  return !error && data !== null;
}
