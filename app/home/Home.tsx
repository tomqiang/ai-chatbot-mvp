'use client'

import dynamic from 'next/dynamic'
import { useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { getApp, type AppId } from '@/shared/apps'
import { useHomePrefs } from './useHomePrefs'
import { clockAt, type Clock, type HomePrefs, type SectionId } from '@/shared/lib/homePrefs'
import { parseRecent, readRecentCookie } from '@/shared/lib/recentApps'
import { AppGlyph } from '@/shared/ui/AppGlyph'
import { AppLink } from '@/shared/ui/AppLink'
import { openApps } from '@/shared/ui/openApps'
import { say } from '@/shared/ui/say'
import { AccountMenu } from './AccountMenu'
import { AppIcon } from './AppIcon'
import { Library } from './Library'
import { ResumeList } from './ResumeList'
import type { Resume } from './resume'
import styles from './home.module.css'

// 点「编辑」才下载
const Customize = dynamic(() => import('./Customize').then((m) => m.Customize), { ssr: false })
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect

export function Home({
  prefs: saved,
  canEdit,
  clock: serverClock,
  name,
  email,
  story,
  recent: serverRecent,
  rows,
  today,
}: {
  prefs: HomePrefs
  canEdit: boolean
  clock: Clock
  name: string
  email: string | null
  story: Resume | null
  recent: AppId[]
  rows: number // 上次「继续上次」有几行，先留好位置
  today: ReactNode
}) {
  const { prefs, status, change, flush } = useHomePrefs(saved, canEdit)
  const [editing, setEditing] = useState(false)
  const [clock, setClock] = useState(serverClock)
  const [recent, setRecent] = useState(serverRecent)

  // 页面可能是从缓存里拿回来的：每次露面都重新看时间和最近开过的。
  useBeforePaint(() => {
    const refresh = () => {
      if (document.hidden) return
      setClock(clockAt(new Date()))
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

  const edit = () => {
    if (canEdit) setEditing(true)
    else say('你存的首页没读出来，刷新一下再改。', { ms: 3000 })
  }

  const shown = (id: SectionId) => !prefs.hidden.includes(id)
  const place = (id: SectionId) => ({ '--at': prefs.order.indexOf(id) }) as CSSProperties
  const others = recent.filter((id) => !shown('favorites') || !prefs.favorites.includes(id)).slice(0, 4)

  return (
    <div className={styles.page} data-theme={prefs.theme} data-compact={prefs.compact || undefined}>
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.wrap}>
        <header className={styles.header}>
          <div>
            <h1>
              {clock.hello}
              {name && `，${name}`}
            </h1>
            <p>{clock.date}</p>
          </div>
          <button type="button" className={styles.round} onClick={openApps} aria-label="找 app">
            <svg viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="9" cy="9" r="5.5" />
              <path d="m13.2 13.2 3.8 3.8" />
            </svg>
          </button>
          {email && <AccountMenu email={email} initial={(name || email).charAt(0).toUpperCase()} onCustomize={edit} />}
        </header>

        {!editing && status === 'failed' && (
          <div className={styles.unsaved} role="alert">
            首页设置未保存，联网后会重试。
            <button type="button" onClick={() => void flush()}>再试一次</button>
          </div>
        )}
        <main className={styles.main}>
          <div className={styles.now}>
            {shown('today') && today && (
              <div className={styles.section} style={place('today')}>
                {today}
              </div>
            )}
            {shown('resume') && <ResumeList story={story} rows={rows} style={place('resume')} />}
          </div>
          <div className={styles.mine}>
            {shown('favorites') && (
              <section className={styles.section} style={place('favorites')} aria-labelledby="favorites">
                <div className={styles.head}>
                  <h2 id="favorites">常用</h2>
                  <button type="button" onClick={edit}>
                    编辑
                  </button>
                </div>
                {prefs.favorites.length ? (
                  <div className={styles.icons}>
                    {prefs.favorites.map((id) => (
                      <AppIcon key={id} app={getApp(id)} />
                    ))}
                  </div>
                ) : (
                  <p className={styles.none}>还没有选常用的，点「编辑」挑几个。</p>
                )}
              </section>
            )}
            {shown('recent') && others.length > 0 && (
              <section className={styles.section} style={place('recent')} aria-labelledby="recent-apps">
                <div className={styles.head}>
                  <h2 id="recent-apps">最近开过</h2>
                </div>
                <div className={styles.recent}>
                  {others.map(getApp).map((app) => (
                    <AppLink key={app.id} href={app.href} whole={app.staticGame}>
                      <span className={styles.small} style={{ background: app.gradient }}>
                        <AppGlyph id={app.id} size={16} />
                      </span>
                      {app.shortName}
                    </AppLink>
                  ))}
                </div>
              </section>
            )}
          </div>
          <Library style={place('all')} />
        </main>

        {!shown('favorites') && (
          <button type="button" className={styles.quiet} onClick={edit}>
            布置首页
          </button>
        )}
      </div>
      {editing && (
        <Customize
          prefs={prefs}
          status={status}
          onChange={change}
          onRetry={() => void flush()}
          onCleared={() => setRecent([])}
          onClose={() => {
            setEditing(false)
            if (status === 'saving') void flush()
          }}
        />
      )}
    </div>
  )
}
