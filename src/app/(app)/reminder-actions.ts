'use server';

import { revalidatePath } from 'next/cache';
import { addDays, slotInstant } from '@/domain/calendar';
import { jerusalemDay } from '@/domain/jerusalem-day';
import { REMINDER_TYPES } from '@/domain/reminders';
import { refuse, studentWrite, type WriteResult } from '@/server/write/student-write';

const KEY = /^(due_tomorrow|overdue_open|target_passed):[0-9a-f-]{36}:\d{4}-\d{2}-\d{2}$/i;

/** Reminders show in the shell of every page. */
function refresh() {
  revalidatePath('/', 'layout');
}

/** "דחה למחר": hidden until 08:00 tomorrow (Jerusalem); the next instance may be pushed again. */
export async function snoozeReminder(key: string): Promise<WriteResult> {
  return studentWrite({
    event: 'reminder.snooze',
    input: () => (typeof key === 'string' && KEY.test(key) ? key : refuse()),
    write: async ({ supabase }, reminderKey) => {
      const until = slotInstant(addDays(jerusalemDay(new Date()), 1), '08:00').toISOString();
      const existing = await supabase.from('reminder_states').select('id, snooze_count').eq('reminder_key', reminderKey).maybeSingle();
      const { error } = existing.data
        ? await supabase.from('reminder_states').update({ snoozed_until: until, snooze_count: existing.data.snooze_count + 1 }).eq('id', existing.data.id)
        : await supabase.from('reminder_states').insert({ reminder_key: reminderKey, snoozed_until: until, snooze_count: 1 });
      return existing.error || error ? 'db' : null;
    },
    refresh,
  });
}

/** "ראיתי": this reminder (one item, reason and date) does not come back; a new date or reason still reminds. */
export async function dismissReminder(key: string): Promise<WriteResult> {
  return studentWrite({
    event: 'reminder.dismiss',
    input: () => (typeof key === 'string' && KEY.test(key) ? key : refuse()),
    write: async ({ supabase }, reminderKey) => {
      // shortcut: "seen" is a snooze with no end, so no schema change; add a dismissed_at column if it ever needs undoing or reporting.
      const until = '9999-12-31T00:00:00.000Z';
      const existing = await supabase.from('reminder_states').select('id').eq('reminder_key', reminderKey).maybeSingle();
      const { error } = existing.data
        ? await supabase.from('reminder_states').update({ snoozed_until: until }).eq('id', existing.data.id)
        : await supabase.from('reminder_states').insert({ reminder_key: reminderKey, snoozed_until: until, snooze_count: 0 });
      return existing.error || error ? 'db' : null;
    },
    refresh,
  });
}

/** Turns a reminder type on or off. */
export async function setReminderType(type: string, enabled: boolean): Promise<WriteResult> {
  return studentWrite({
    event: 'reminder.settings',
    input: () => ((REMINDER_TYPES as readonly string[]).includes(type) && typeof enabled === 'boolean' ? { type, enabled } : refuse()),
    write: async ({ supabase }, setting) => {
      const existing = await supabase.from('reminder_settings').select('id').eq('reminder_type', setting.type).maybeSingle();
      const { error } = existing.data
        ? await supabase.from('reminder_settings').update({ enabled: setting.enabled }).eq('id', existing.data.id)
        : await supabase.from('reminder_settings').insert({ reminder_type: setting.type, enabled: setting.enabled });
      return existing.error || error ? 'db' : null;
    },
    refresh,
  });
}
