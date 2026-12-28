// 整个网站的离线兜底。原则：只存不含个人内容的东西，页面永远先问服务器。
// - 存：离线说明页、带哈希名字的脚本和样式、磕线的空壳页面（记录在本机 localStorage，不在这里）。
// - 不碰：/api/ 全部（登录、数据、照片、实时联机）、视频和音频、游戏文件、别的网站。
// /apps/workout 有自己的 workout-sw.js，范围更小，归它管。
// 改了这个文件里存的东西就把版本号加一。要停用：把 fetch 监听删掉再发一版。
const VERSION = 'v1'
const PAGES = `site-pages-${VERSION}`
const STATIC = `site-static-${VERSION}`
const OFFLINE = '/offline.html'
const SHELLS = ['/apps/climb'] // 没有网也能打开的页面
const MAX_STATIC = 220

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(PAGES)
      .then(async (cache) => {
        const response = await fetch(OFFLINE, { redirect: 'error', cache: 'no-store' })
        if (!response.ok) throw new Error('offline page unavailable')
        await cache.put(OFFLINE, response)
      })
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(names.filter((n) => n.startsWith('site-') && n !== PAGES && n !== STATIC).map((n) => caches.delete(n)))
      await self.registration.navigationPreload?.enable()
      await self.clients.claim()
    })()
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || request.headers.has('range')) return
  if (url.pathname.startsWith('/api/')) return
  if (request.mode === 'navigate') event.respondWith(page(event, url))
  else if (url.pathname.startsWith('/_next/static/')) event.respondWith(asset(event))
})

async function page(event, url) {
  const shell = SHELLS.includes(url.pathname) ? url.pathname : ''
  try {
    const response = (await event.preloadResponse) || (await fetch(event.request))
    // 跳去登录页的、出错的都不存
    if (shell && response.ok && response.type === 'basic' && !response.redirected) {
      const copy = response.clone()
      event.waitUntil(caches.open(PAGES).then((cache) => cache.put(shell, copy)).catch(() => {}))
    }
    return response
  } catch {
    const cache = await caches.open(PAGES)
    return (shell && (await cache.match(shell))) || (await cache.match(OFFLINE)) || Response.error()
  }
}

// 文件名带内容的哈希，名字一样内容就一样，存着的可以直接用。
async function asset(event) {
  const cache = await caches.open(STATIC)
  const saved = await cache.match(event.request)
  if (saved) return saved
  const response = await fetch(event.request)
  if (response.ok && response.type === 'basic') {
    const copy = response.clone()
    event.waitUntil(
      cache
        .put(event.request, copy)
        .then(async () => {
          const keys = await cache.keys()
          await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_STATIC)).map((key) => cache.delete(key)))
        })
        .catch(() => {})
    )
  }
  return response
}
