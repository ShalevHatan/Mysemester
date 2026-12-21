'use client';

import { useEffect, useState, useTransition } from 'react';
import { deleteSubscription, isMySubscription, saveSubscription } from '@/app/(app)/settings/push-actions';
import { Button } from '@/components/ui/Button';

type State = 'checking' | 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on';

const urlBase64ToUint8Array = (b64: string) => {
  const padded = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** An iPhone or iPad (by the user agent), and whether the app runs installed from the home screen and not in a browser tab. */
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** The current device's push subscription, if any (without asking for permission). */
async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Unsubscribes this device (best effort): used when signing out. */
export async function unsubscribeThisDevice() {
  try {
    if (!('serviceWorker' in navigator)) return;
    const sub = await currentSubscription();
    if (!sub) return;
    await deleteSubscription(sub.endpoint);
    await sub.unsubscribe();
  } catch {
    // Signing out never waits on push.
  }
}

/**
 * "הפעל התראות במכשיר הזה": asks for permission, subscribes this device and saves it. Off by
 * default; the reminder center works without it. On iPhone, Web Push needs "הוסף למסך הבית" first.
 */
export function PushControls({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>('checking');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const check = async () => {
      if (!publicKey || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setState(isIos() && !isStandalone() ? 'ios-install' : 'unsupported');
        return;
      }
      if (Notification.permission === 'denied') return setState('denied');
      const sub = await currentSubscription();
      // A subscription left by another user of this browser is not this user's: show it as off.
      setState(sub && (await isMySubscription(sub.endpoint)) ? 'on' : 'off');
    };
    void check();
  }, [publicKey]);

  const enable = () =>
    start(async () => {
      setError(null);
      try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setState(permission === 'denied' ? 'denied' : 'off');
          return;
        }
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        await navigator.serviceWorker.ready;
        // Another user's subscription on this browser is dropped first, so this user gets a new one of
        // their own (the endpoint is unique, so saving the old one would quietly keep it theirs).
        await (await reg.pushManager.getSubscription())?.unsubscribe();
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey!) });
        const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
        const r = await saveSubscription(json);
        if (!r.ok) {
          await sub.unsubscribe();
          setError('לא הצלחנו להפעיל התראות. נסה שוב.');
          return;
        }
        setState('on');
      } catch {
        setError('לא הצלחנו להפעיל התראות במכשיר הזה.');
      }
    });

  const disable = () =>
    start(async () => {
      await unsubscribeThisDevice();
      setState('off');
    });

  return (
    <div className="flex flex-col gap-2" aria-busy={pending || state === 'checking'}>
      {state === 'checking' ? <p className="text-text-muted">בודק את המכשיר…</p> : null}
      {state === 'unsupported' ? <p className="text-text-muted">הדפדפן הזה לא תומך בהתראות. מרכז התזכורות (הפעמון) זמין גם בלעדיהן.</p> : null}
      {state === 'ios-install' ? (
        <p className="text-text-muted">
          באייפון, התראות עובדות רק מהאפליקציה שעל מסך הבית: בספארי, לחץ על ״שתף״ ואז ״הוסף למסך הבית״, פתח משם וחזור לכאן.
        </p>
      ) : null}
      {state === 'denied' ? <p className="text-text-muted">ההתראות חסומות בהגדרות הדפדפן לאתר הזה. כדי להפעיל, אפשר אותן שם ורענן.</p> : null}
      {state === 'off' ? (
        <Button variant="primary" className="self-start" onClick={enable} disabled={pending}>
          הפעל התראות במכשיר הזה
        </Button>
      ) : null}
      {state === 'on' ? (
        <>
          <p>ההתראות פעילות במכשיר הזה.</p>
          <Button variant="secondary" className="self-start" onClick={disable} disabled={pending}>
            בטל התראות במכשיר הזה
          </Button>
        </>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
