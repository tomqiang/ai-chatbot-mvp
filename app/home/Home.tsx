'use client'

import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { getApp, type AppId } from '@/shared/apps'
import { accountFetch } from '@/shared/lib/accountClient'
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
  const router = useRouter()
  const [prefs, setPrefs] = useState(saved)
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

  // 改了马上看得到，停手半秒再存；一次只发一份，发的总是最新的。
  const [status, setStatus] = useState<'' | 'saving' | 'saved' | 'failed'>('')
  const queued = useRef<{ prefs: HomePrefs | null }>()
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const sending = useRef(false)
  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    timer.current = undefined
    if (sending.current || !queued.current) return
    sending.current = true
    let ok = true
    while (ok && queued.current) {
      const next: { prefs: HomePrefs | null } = queued.current
      queued.current = undefined
      try {
        // keepalive：改完马上点进 app，也能存完
        const r = await accountFetch('/api/home', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next), keepalive: true })
        ok = r.ok
      } catch {
        ok = false
      }
      if (!ok) queued.current ??= next
    }
    sending.current = false
    setStatus(ok ? 'saved' : 'failed')
  }, [])
  const change = (next: HomePrefs, reset = false) => {
    // 「今天」是服务器画的，藏起来以后再打开要重新要一次
    const again = !today && prefs.hidden.includes('today') && !next.hidden.includes('today')
    setPrefs(next)
    setStatus('saving')
    queued.current = { prefs: reset ? null : next }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush().then(() => again && router.refresh()), 500)
  }
  useEffect(() => {
    const away = () => {
      if (document.visibilityState === 'hidden' && timer.current) void flush()
    }
    document.addEventListener('visibilitychange', away)
    return () => {
      document.removeEventListener('visibilitychange', away)
      if (timer.current) void flush()
    }
  }, [flush])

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
            if (timer.current) void flush()
          }}
        />
      )}
    </div>
  )
}
