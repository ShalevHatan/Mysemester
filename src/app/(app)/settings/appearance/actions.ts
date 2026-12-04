'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { CANVAS_COOKIE, CANVAS_THEMES } from '@/domain/canvas-theme';
import { requireUser } from '@/server/auth/require-user';

type Result = { ok: boolean };

const YEAR = 60 * 60 * 24 * 365;

/** Keeps the canvas color in a cookie on this device. The root layout reads it on every request. */
export async function setCanvasTheme(theme: string): Promise<Result> {
  await requireUser();
  if (!(CANVAS_THEMES as readonly unknown[]).includes(theme)) return { ok: false };
  const store = await cookies();
  store.set(CANVAS_COOKIE, theme, {
    path: '/',
    maxAge: YEAR,
    sameSite: 'lax',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
  });
  revalidatePath('/', 'layout');
  return { ok: true };
}
