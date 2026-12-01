import { NextResponse } from 'next/server';
import { publicEnv } from '@/lib/env';
import { createSupabaseServerClient } from '@/server/supabase/server';

export async function POST() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL('/login', publicEnv.siteUrl), 303);
}
