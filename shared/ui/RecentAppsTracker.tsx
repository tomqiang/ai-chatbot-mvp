'use client'

import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { appAtPath, rememberApp } from '@/shared/lib/recentApps'

// Remembers which app was opened last, for the top row of the home page.
export function RecentAppsTracker() {
  const pathname = usePathname()

  useEffect(() => {
    const app = appAtPath(pathname)
    if (app) rememberApp(app.id)
  }, [pathname])

  // Three games are plain HTML pages without this component, so count the tap as well.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      const app = link && appAtPath(link.getAttribute('href') ?? '')
      if (app) rememberApp(app.id)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  return null
}
