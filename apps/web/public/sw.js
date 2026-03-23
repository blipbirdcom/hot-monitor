self.addEventListener('push', (event) => {
  const payload = event.data ? event.data.json() : { title: 'Hot Monitor', body: '收到新的热点信号。' };

  event.waitUntil(
    self.registration.showNotification(payload.title || 'Hot Monitor', {
      body: payload.body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: {
        url: payload.url || '/',
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow(event.notification.data?.url || '/'));
});
