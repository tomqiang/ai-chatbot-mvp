'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { appAtPath, rememberApp } from '@/shared/lib/recentApps'
import type { AppId } from '@/shared/apps'

// Remembers which app was opened last, for the top row of the home page, and
// tells the server once per app per visit so 「应用总览」 can show last-used
// times and open counts for this account. Reporting must never break the app:
// failures are ignored.
export function RecentAppsTracker() {
  const pathname = usePathname()
  const reported = useRef<Set<AppId>>(new Set())

  useEffect(() => {
    const report = (id: AppId) => {
      // 总览页不汇总它自己，不用记，省一次写入。
      if (id === 'overview' || reported.current.has(id)) return
      reported.current.add(id)
      try {
        fetch('/api/overview/open', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appId: id }),
          keepalive: true,
          cache: 'no-store',
        }).catch(() => {})
      } catch {
        // ignore
      }
    }

    const app = appAtPath(pathname)
    if (app) {
      rememberApp(app.id)
      if (!app.staticGame) report(app.id)
    }

    // 独立游戏跳转到静态页面后自行上报，点击只更新首页最近使用。
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      const target = link && appAtPath(link.getAttribute('href') ?? '')
      if (target) {
        rememberApp(target.id)
        if (!target.staticGame) report(target.id)
      }
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [pathname])

  return null
}
