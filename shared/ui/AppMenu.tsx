'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { SportsShell } from './SportsShell'
import { useContext, useEffect, useRef, useState } from 'react'
import styles from './AppFrame.module.css'
import { openApps } from './openApps'

export interface MenuLink {
  href: string
  label: string
}

// 顶栏右边的「更多」。每个 app 都有的几项在这里，app 自己的（比如设置）由 AppFrame 传进来放最上面。
export function AppMenu({ links = [] }: { links?: MenuLink[] }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const sports = useContext(SportsShell)
  const path = usePathname()
  const films = sports && (path === '/apps/golf' || path === '/apps/swing')
  const all = sports ? links : [...links, { href: '/', label: '应用中心' }, { href: '/apps/overview', label: '应用总览' }, { href: '/changelog', label: '更新日志' }]
  return (
    <div className={styles.more} ref={box}>
      <button ref={button} type="button" className={styles.round} aria-label="更多" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true">
          <circle cx="4" cy="10" r="1.7" />
          <circle cx="10" cy="10" r="1.7" />
          <circle cx="16" cy="10" r="1.7" />
        </svg>
      </button>
      {open && (
        <nav className={styles.menu} aria-label="更多">
          {films && <a href="/watch/films" onClick={() => setOpen(false)}>挥杆录像与回放</a>}
          {sports ? <a href="/" onClick={() => setOpen(false)}>返回运动首页</a> : <button
            type="button"
            onClick={() => {
              setOpen(false)
              openApps()
            }}
          >
            换个 app
          </button>}
          {all.map((link) => (
            <Link key={link.href} href={link.href} onClick={() => setOpen(false)}>
              {link.label}
            </Link>
          ))}
        </nav>
      )}
    </div>
  )
}
