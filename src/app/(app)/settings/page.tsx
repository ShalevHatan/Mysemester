import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { requireUser } from '@/server/auth/require-user';

export default async function SettingsIndex() {
  // Opt out of prerendering first: token expiry checks read the current time.
  await connection();
  await requireUser();
  redirect('/settings/sources');
}
