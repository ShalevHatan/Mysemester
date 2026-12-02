'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

type Result = { ok: boolean };
const B64URL = /^[A-Za-z0-9_-]+=*$/;

function validEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 2000) return false;
  try {
    return new URL(endpoint).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Saves this device's push subscription (the keys are never read back by the app). */
export async function saveSubscription(sub: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<Result> {
  const claims = await requireUser();
  if (claims.is_anonymous === true) return { ok: false };
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  if (!validEndpoint(sub?.endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string' || !B64URL.test(p256dh) || !B64URL.test(auth)) {
    return { ok: false };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('push_subscriptions').insert({ endpoint: sub.endpoint, p256dh, auth });
  // The same device subscribing again is already saved.
  if (error && error.code !== '23505') {
    logEvent('push.subscribe', { userId: claims.sub, status: 'error', code: error.code ?? 'db' });
    return { ok: false };
  }
  revalidatePath('/settings/notifications');
  return { ok: true };
}

/** Removes this device's subscription (turning push off here, or signing out). */
export async function deleteSubscription(endpoint: string): Promise<Result> {
  const claims = await requireUser();
  if (!validEndpoint(endpoint)) return { ok: false };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint);
  if (error) {
    logEvent('push.unsubscribe', { userId: claims.sub, status: 'error', code: error.code ?? 'db' });
    return { ok: false };
  }
  revalidatePath('/settings/notifications');
  return { ok: true };
}
