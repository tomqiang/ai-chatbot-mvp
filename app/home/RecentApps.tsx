'use client'

import { useEffect, useLayoutEffect, useState } from 'react'
import { getApp, type AppId } from '@/shared/apps'
import { parseRecent, readRecentCookie, recentRow } from '@/shared/lib/recentApps'
import { AppIcon } from './AppIcon'
import styles from './home.module.css'

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

export function RecentApps({ initial }: { initial: AppId[] }) {
  const [recent, setRecent] = useState(initial)

  // The page can come back from the browser's or the router's cache with an old
  // order, so look again every time it is shown.
  useBeforePaint(() => {
    const refresh = () => {
      if (document.hidden) return
      setRecent(parseRecent(readRecentCookie(), document.documentElement.dataset.account ?? ''))
    }
    refresh()
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const row = recentRow(recent)
  return (
    <section className={styles.recent} aria-labelledby="recent-apps">
      <h2 id="recent-apps" className={styles.groupName}>{row.title}</h2>
      <div className={styles.dock}>
        {row.ids.map((id) => <AppIcon key={id} app={getApp(id)} />)}
      </div>
    </section>
  )
}
