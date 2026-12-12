// Service worker for Web Push (design §10). It shows the generic message the server sends and
// opens the item when the notification is clicked. No caching, no fetch handling.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  // The lock screen gets a general message only (product spec §6); details are behind sign-in.
  const title = typeof data.title === 'string' ? data.title : 'הסמסטר שלי';
  const body = typeof data.body === 'string' ? data.body : 'יש פריט לימודים שדורש תשומת לב';
  // A path on this site only. Compared by origin, not by pattern: the URL parser drops tabs and
  // newlines, so "/<tab>/host" would pass a check on the second character and open another site.
  const url = typeof data.url === 'string' && sameSitePath(data.url) ? data.url : '/';
  event.waitUntil(
    self.registration.showNotification(title, { body, dir: 'rtl', lang: 'he', tag: data.tag || undefined, data: { url } }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = event.notification.data?.url;
  const url = new URL(typeof raw === 'string' && sameSitePath(raw) ? raw : '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const w of windows) {
        if (w.url === url && 'focus' in w) return w.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});

function sameSitePath(value) {
  if (!value.startsWith('/')) return false;
  try {
    return new URL(value, self.location.origin).origin === self.location.origin;
  } catch {
    return false;
  }
}
