'use server';

import { revalidatePath } from 'next/cache';
import { addDays } from '@/domain/calendar';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { REMINDER_TYPES } from '@/domain/reminders';
import { slotInstant } from '@/domain/calendar';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

const KEY = /^(due_tomorrow|overdue_open|target_passed):[0-9a-f-]{36}:\d{4}-\d{2}-\d{2}$/i;
type Result = { ok: boolean };

function revalidate() {
  revalidatePath('/', 'layout');
}

/** "דחה למחר": hidden until 08:00 tomorrow (Jerusalem); the next instance may be pushed again. */
export async function snoozeReminder(key: string): Promise<Result> {
  const claims = await requireUser();
  if (typeof key !== 'string' || !KEY.test(key)) return { ok: false };
  const until = slotInstant(addDays(jerusalemDay(new Date()), 1), '08:00').toISOString();
  const supabase = await createSupabaseServerClient();
  const existing = await supabase.from('reminder_states').select('id, snooze_count').eq('reminder_key', key).maybeSingle();
  const { error } = existing.data
    ? await supabase.from('reminder_states').update({ snoozed_until: until, snooze_count: existing.data.snooze_count + 1 }).eq('id', existing.data.id)
    : await supabase.from('reminder_states').insert({ reminder_key: key, snoozed_until: until, snooze_count: 1 });
  if (existing.error || error) {
    logEvent('reminder.snooze', { userId: claims.sub, status: 'error', code: 'db' });
    return { ok: false };
  }
  revalidate();
  return { ok: true };
}

/** Turns a reminder type on or off. */
export async function setReminderType(type: string, enabled: boolean): Promise<Result> {
  const claims = await requireUser();
  if (!(REMINDER_TYPES as readonly string[]).includes(type) || typeof enabled !== 'boolean') return { ok: false };
  const supabase = await createSupabaseServerClient();
  const existing = await supabase.from('reminder_settings').select('id').eq('reminder_type', type).maybeSingle();
  const { error } = existing.data
    ? await supabase.from('reminder_settings').update({ enabled }).eq('id', existing.data.id)
    : await supabase.from('reminder_settings').insert({ reminder_type: type, enabled });
  if (existing.error || error) {
    logEvent('reminder.settings', { userId: claims.sub, status: 'error', code: 'db' });
    return { ok: false };
  }
  revalidate();
  return { ok: true };
}
