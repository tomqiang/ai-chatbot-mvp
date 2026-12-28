// Cache only the blank form after sign-in. All personal pages, APIs and photos stay network-only.
const CACHE = 'workout-quick-v3'
const FORM = '/workout-offline.html'
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(async (cache) => {
        const response = await fetch(FORM, { redirect: 'error' })
        if (!response.ok) throw new Error('Offline form unavailable')
        await cache.put(FORM, response)
      })
      .then(() => self.skipWaiting())
  )
})
self.addEventListener('activate', (event) =>
  event.waitUntil(
    // 旧版本的离线表单缓存清掉，只留当前这一份。整站的 sw.js 存的不归这里管。
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith('workout-quick') && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  )
)
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.mode !== 'navigate' || url.origin !== self.location.origin || !/^\/apps\/workout(\/|$)/.test(url.pathname)) return
  event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then((cache) => cache.match(FORM))))
})
