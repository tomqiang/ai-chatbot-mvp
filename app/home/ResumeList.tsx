'use client'

import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react'
import { getApp } from '@/shared/apps'
import { accountKey, pageOwner } from '@/shared/lib/accountClient'
import { keep, kept } from '@/shared/lib/localKeep'
import { AppGlyph } from '@/shared/ui/AppGlyph'
import { AppLink } from '@/shared/ui/AppLink'
import { say } from '@/shared/ui/say'
import { localResumes, pickResumes, type Resume } from './resume'
import styles from './home.module.css'

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect
const SKIP = 'home-skip'

function look(story: Resume | null): Resume[] {
  try {
    const now = new Date()
    const local = localResumes(pageOwner(), kept, now, now.toLocaleDateString('en-CA'))
    return pickResumes(local, story, kept<Record<string, string>>(accountKey(SKIP)) ?? {})
  } catch {
    return story ? [story] : [] // 没登录
  }
}

export function ResumeList({ story, rows, style }: { story: Resume | null; rows: number; style: CSSProperties }) {
  const [list, setList] = useState<Resume[] | null>(null) // null：还没看过这台设备

  useBeforePaint(() => {
    const refresh = () => {
      if (document.hidden) return
      const next = look(story)
      setList(next)
      // 下次服务器先留这么多行，图标不跳
      document.cookie = `home-rows=${next.length}; Path=/; Max-Age=31536000; SameSite=Lax`
    }
    refresh()
    window.addEventListener('pageshow', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('pageshow', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [story])

  const skip = (item: Resume) => {
    const key = accountKey(SKIP)
    const before = kept<Record<string, string>>(key) ?? {}
    keep(key, { ...before, [item.id]: item.mark })
    setList(look(story))
    say('先不提这个了', {
      undo: () => {
        keep(key, before)
        setList(look(story))
      },
    })
  }

  // 服务器不知道这台设备上有什么：上次有几行就先空几行
  if (!list) {
    if (!rows) return null
    return <div className={styles.section} style={{ ...style, minHeight: 41 + rows * 65 }} aria-hidden="true" />
  }
  if (!list.length) return null
  return (
    <section className={styles.section} style={style} aria-labelledby="resume">
      <div className={styles.head}>
        <h2 id="resume">继续上次</h2>
      </div>
      <ul className={styles.resume}>
        {list.map((item) => {
          const app = getApp(item.app)
          return (
            <li key={item.id}>
              <AppLink href={item.href}>
                <span className={styles.small} style={{ background: app.gradient }}>
                  <AppGlyph id={app.id} size={20} />
                </span>
                <span className={styles.words}>
                  <b>{app.shortName}</b>
                  <small>{item.text}</small>
                </span>
                <em>{item.go}</em>
              </AppLink>
              <button type="button" onClick={() => skip(item)} aria-label={`先不提${app.shortName}`}>
                <svg viewBox="0 0 12 12" width="12" height="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                  <path d="m2.5 2.5 7 7m0-7-7 7" />
                </svg>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
