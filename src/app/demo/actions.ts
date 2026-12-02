'use server';

import { redirect } from 'next/navigation';
import { publicEnv } from '@/lib/env';
import { seedDemo } from '@/server/demo/seed-demo';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

/**
 * Starts a demo: an anonymous session with its own made-up data, deleted after 24 hours.
 * When a CAPTCHA is configured (NEXT_PUBLIC_TURNSTILE_SITE_KEY) the form carries the widget's
 * token, and the Auth server verifies it before it makes the account.
 */
export async function startDemo(formData: FormData): Promise<void> {
  let captchaToken: string | undefined;
  if (publicEnv.turnstileSiteKey !== null) {
    const value = formData.get('cf-turnstile-response');
    captchaToken = typeof value === 'string' ? value.trim() : '';
    if (!captchaToken || captchaToken.length > 4096) redirect('/demo?error=captcha');
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInAnonymously(captchaToken ? { options: { captchaToken } } : undefined);
  if (error || !data.user) {
    const captcha = error?.code === 'captcha_failed';
    logEvent('demo.start', { status: 'error', code: captcha ? 'captcha_failed' : 'sign_in' });
    redirect(captcha ? '/demo?error=captcha' : '/demo?error=1');
  }
  const seeded = await seedDemo(data.user.id);
  if (!seeded.ok) {
    logEvent('demo.start', { userId: data.user.id, status: 'error', code: 'seed' });
    redirect('/demo?error=1');
  }
  redirect('/');
}
