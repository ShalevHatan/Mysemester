'use server';

import { redirect } from 'next/navigation';
import { deleteUserAccount } from '@/server/account/delete-user';
import { requireLiveUser } from '@/server/auth/require-user';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

const CONFIRM = 'מחק';

/** The form's state between submits (useActionState). */
export type DeleteState = { error: string | null };

/**
 * Deletes the signed-in student's account and everything in it, after they typed "מחק".
 * The device's push subscription is removed by the page first; the rows cascade.
 */
export async function deleteAccount(_prev: DeleteState, form: FormData): Promise<DeleteState> {
  const claims = await requireLiveUser();
  if (String(form.get('confirm') ?? '').trim() !== CONFIRM) return { error: `כדי למחוק, הקלד ״${CONFIRM}״.` };
  const result = await deleteUserAccount(claims.sub);
  if (!result.ok) {
    logEvent('account.delete', { userId: claims.sub, status: 'error', code: 'delete' });
    return { error: 'לא הצלחנו למחוק את החשבון. שום דבר לא נמחק; נסה שוב.' };
  }
  logEvent('account.delete', { status: 'success' });
  // The session belongs to a user that no longer exists: drop it on this device.
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  redirect('/login?deleted=1');
}
