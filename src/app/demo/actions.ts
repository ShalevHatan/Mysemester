'use server';

import { redirect } from 'next/navigation';
import { publicEnv } from '@/lib/env';
import { demoIsFull, seedDemo } from '@/server/demo/seed-demo';
import { logEvent } from '@/server/log';
import { createSupabaseServerClient } from '@/server/supabase/server';

/**
 * Starts a demo: an anonymous session with its own made-up data, deleted after 2 hours. At most 5
 * exist at a time; the database refuses the 6th, and the visitor is told the demo is full.
 * When a CAPTCHA is configured (NEXT_PUBLIC_TURNSTILE_SITE_KEY) the form carries the widget's
 * token, and the Auth server verifies it before it makes the account.
 * A signed-in visitor goes home instead: a demo session would replace theirs in this browser
 * without ending it.
 */
export async function startDemo(formData: FormData): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { data: current } = await supabase.auth.getClaims();
  if (current?.claims) redirect('/');

  let captchaToken: string | undefined;
  if (publicEnv.turnstileSiteKey !== null) {
    const value = formData.get('cf-turnstile-response');
    captchaToken = typeof value === 'string' ? value.trim() : '';
    if (!captchaToken || captchaToken.length > 4096) redirect('/demo?error=captcha');
  }
  const { data, error } = await supabase.auth.signInAnonymously(captchaToken ? { options: { captchaToken } } : undefined);
  if (error || !data.user) {
    const captcha = error?.code === 'captcha_failed';
    const full = !captcha && (await demoIsFull());
    logEvent('demo.start', { status: 'error', code: captcha ? 'captcha_failed' : full ? 'full' : 'sign_in' });
    redirect(captcha ? '/demo?error=captcha' : full ? '/demo?error=full' : '/demo?error=1');
  }
  const seeded = await seedDemo(data.user.id);
  if (!seeded.ok) {
    logEvent('demo.start', { userId: data.user.id, status: 'error', code: 'seed' });
    redirect('/demo?error=1');
  }
  redirect('/');
}
