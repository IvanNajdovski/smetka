// No fetch handler or cache. Only display push messages for this origin.
self.addEventListener('push', (event) => {
  if (!event.data) return;
  const { title, body, url, tag } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { body, tag, data: { url } }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url;
  const path =
    typeof target === 'string' &&
    /^\/(?:(?:en|sq)\/)?(?:notifications|(?:products|list)\/[a-f0-9-]{36})$/.test(target)
      ? target
      : '/notifications';
  event.waitUntil(self.clients.openWindow(new URL(path, self.location.origin).href));
});
