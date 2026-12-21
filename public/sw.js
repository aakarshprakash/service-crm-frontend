/*
 * Servon's pop-up notifications (standard Web Push). This worker only shows notifications:
 * it has no fetch handler and caches nothing, so it can never serve an old version of the app.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let note = {};
  try {
    note = event.data ? event.data.json() : {};
  } catch {
    /* not ours or damaged: still show something, browsers require it */
  }
  const id = note.data && note.data.notification_id;
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(note.title || 'Servon', {
        body: note.body || '',
        icon: '/notification-icon.png',
        badge: '/notification-badge.png',
        tag: id ? `servon-${id}` : undefined,
        data: { type: note.type, data: note.data || {} },
      }),
      // Open tabs refresh the bell now instead of at their next check.
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((tabs) => tabs.forEach((tab) => tab.postMessage({ kind: 'servon-push' }))),
    ]),
  );
});

/** Asks an open Servon tab to show what the notification is about. False if that tab can't (signed out, customer portal). */
function openInTab(tab, note) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve(true);
    setTimeout(() => resolve(false), 700);
    tab.postMessage({ kind: 'servon-open', note }, [channel.port2]);
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const note = event.notification.data || {};
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      tabs.sort((a, b) => Number(b.focused) - Number(a.focused));
      for (const tab of tabs) {
        if (await openInTab(tab, note)) {
          await tab.focus().catch(() => undefined);
          return;
        }
      }
      const query = new URLSearchParams({ type: note.type || '', data: JSON.stringify(note.data || {}) });
      await self.clients.openWindow(`/notification?${query}`);
    })(),
  );
});
