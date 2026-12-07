import { redirect } from 'next/navigation';
import { requireUser } from '@/server/auth/require-user';

// This page only checks the session and sends the student on, so there is nothing to show while
// it waits: it is allowed to block.
export const instant = false;

export default async function SettingsIndex() {
  await requireUser();
  redirect('/settings/sources');
}
