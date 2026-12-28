'use client'

import { useEffect } from 'react'

// 装上 public/sw.js（离线兜底）。没登录时把存过的页面清掉，别留给下一个用这台设备的人。
function register() {
  return navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
}

// 站内跳转只请求 Next 的数据，首次打开也可能早于 service worker 安装。
export async function prepareClimb(owner: string) {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
  // 即使从有自己 worker 的健身页跳过来，也只交给站点根目录的 worker。
  const registration = (await navigator.serviceWorker.getRegistration('/')) ?? (await register())
  if (!registration.active) await navigator.serviceWorker.ready
  const worker = registration.active
  if (owner === document.documentElement.dataset.account && owner === localStorage.getItem('site-account')) {
    worker?.postMessage({ type: 'prepare-climb', owner })
  }
}

export function SiteWorker() {
  useEffect(() => {
    if (!document.documentElement.dataset.account) {
      forgetPages()
      return
    }
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    // 等页面自己先忙完
    const start = () => void register().catch(() => {})
    const timer = setTimeout(start, 3000)
    // 升级期间旧版可能已接到准备请求。新版接管并清理旧缓存后再补一次。
    const upgrade = () => {
      const owner = document.documentElement.dataset.account
      if (owner && location.pathname === '/apps/climb') void prepareClimb(owner).catch(() => {})
    }
    const hadWorker = !!navigator.serviceWorker.controller
    if (hadWorker) navigator.serviceWorker.addEventListener('controllerchange', upgrade)
    return () => {
      clearTimeout(timer)
      navigator.serviceWorker.removeEventListener('controllerchange', upgrade)
    }
  }, [])
  return null
}

export function forgetPages() {
  if ('caches' in window) {
    void caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('site-pages')).map((n) => caches.open(n).then((c) => c.delete('/apps/climb')))))
      .catch(() => {})
  }
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('climb-last:')) localStorage.removeItem(key)
  } catch {}
}
