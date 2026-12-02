import { redirect } from 'next/navigation';
import { requireUser } from '@/server/auth/require-user';

export default async function SettingsIndex() {
  await requireUser();
  redirect('/settings/sources');
}
