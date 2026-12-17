// Cache only the public, empty form. All signed-in HTML, APIs and photos stay network-only.
const CACHE = 'workout-quick-v1'
const FORM = '/workout-offline.html'
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(FORM))
      .then(() => self.skipWaiting())
  )
})
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.mode !== 'navigate' || url.origin !== self.location.origin || !/^\/apps\/workout(\/|$)/.test(url.pathname)) return
  event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then((cache) => cache.match(FORM))))
})
