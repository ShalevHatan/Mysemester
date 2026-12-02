'use server';

import { redirect } from 'next/navigation';
import { seedDemo } from '@/server/demo/seed-demo';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

/** Starts a demo: an anonymous session with its own made-up data, deleted after 24 hours. */
export async function startDemo(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) {
    logEvent('demo.start', { status: 'error', code: 'sign_in' });
    redirect('/demo?error=1');
  }
  const seeded = await seedDemo(data.user.id);
  if (!seeded.ok) {
    logEvent('demo.start', { userId: data.user.id, status: 'error', code: 'seed' });
    redirect('/demo?error=1');
  }
  redirect('/');
}
