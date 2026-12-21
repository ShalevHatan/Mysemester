import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Suspense } from 'react';
import { CanvasPicker } from '@/components/settings/CanvasPicker';
import { SettingsNav } from '@/components/settings/SettingsNav';
import { CANVAS_COOKIE, parseCanvasTheme } from '@/domain/canvas-theme';
import { requireUser } from '@/server/auth/require-user';

export const metadata: Metadata = { title: 'מראה' };

/** The background color choice, read from this device's cookie. */
async function Settings() {
  await requireUser();
  const current = parseCanvasTheme((await cookies()).get(CANVAS_COOKIE)?.value);
  return (
    <section aria-labelledby="canvas-title" className="material flex flex-col gap-3 p-5 md:p-6">
      <h2 id="canvas-title" className="text-card">
        צבע הרקע
      </h2>
      <p className="text-sm text-text-muted">הבחירה נשמרת במכשיר הזה. הכרטיסים נשארים בהירים בכל צבע.</p>
      <CanvasPicker current={current} labelledBy="canvas-title" />
    </section>
  );
}

export default function AppearancePage() {
  return (
    <div className="flex max-w-prose flex-col gap-6">
      <h1 className="text-2xl font-semibold">הגדרות</h1>
      <SettingsNav current="appearance" />
      <Suspense
        fallback={
          <p role="status" className="text-text-muted">
            טוען…
          </p>
        }
      >
        <Settings />
      </Suspense>
    </div>
  );
}
