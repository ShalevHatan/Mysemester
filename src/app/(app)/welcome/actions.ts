'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

/**
 * "דלג בינתיים" on the last step: remembers that the student has seen the guide, so the home page
 * stops sending them to it. The caller then loads the home page. A failed save is logged and not
 * shown: the guide is a help, never a gate.
 */
export async function finishWelcome(): Promise<void> {
  const claims = await requireUser();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc('mark_welcome_seen');
  if (error) logEvent('welcome.finish', { userId: claims.sub, status: 'error', code: error.code ?? 'db' });
  revalidatePath('/');
}
