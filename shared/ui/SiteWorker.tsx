'use client'

import { useEffect } from 'react'

// 装上 public/sw.js（离线兜底）。没登录时把存过的页面清掉，别留给下一个用这台设备的人。
export function SiteWorker() {
  useEffect(() => {
    if (!document.documentElement.dataset.account) {
      forgetPages()
      return
    }
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    // 等页面自己先忙完
    const start = () => void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {})
    const timer = setTimeout(start, 3000)
    return () => clearTimeout(timer)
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
