self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {}
  e.waitUntil(self.registration.showNotification(d.title || 'طلبك جاهز', {
    body: d.body, tag: d.tag, renotify: !!d.tag, requireInteraction: true, icon: '/icon-192.png',
    dir: 'rtl', lang: 'ar', vibrate: [400, 150, 400, 150, 400], data: { url: d.url || '/' },
  }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = e.notification.data.url
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => {
    const open = list.find((c) => c.url === url)
    return open ? open.focus() : self.clients.openWindow(url)
  }))
})
