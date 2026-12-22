'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'
import { SyncStatus } from './Offline'
import { SettingsProvider, useSettings } from './SettingsContext'
import { GearIcon, HistoryIcon, LogIcon, ProgressIcon, ReviewIcon, TimerIcon } from './icons'
import s from './workout.module.css'

const TABS = [
  { href: '/apps/workout', label: '记录', Icon: LogIcon },
  { href: '/apps/workout/live', label: '训练', Icon: TimerIcon },
  { href: '/apps/workout/history', label: '历史', Icon: HistoryIcon },
  { href: '/apps/workout/progress', label: '进度', Icon: ProgressIcon },
  { href: '/apps/workout/review', label: '回顾', Icon: ReviewIcon },
]

function Nav() {
  const path = usePathname()
  return (
    <nav className={s.nav} aria-label="健身记录">
      {TABS.map(({ href, label, Icon }) => {
        const on = href === '/apps/workout' ? path === href : path?.startsWith(href)
        return (
          <Link key={href} href={href} className={`${s.tab} ${on ? s.tabOn : ''}`} aria-current={on ? 'page' : undefined}>
            <Icon />
            <span>{label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

function SettingsBadge() {
  const { settings } = useSettings()
  return (
    <Link href="/apps/workout/settings" className={s.unitsLink} aria-label="设置">
      <span>
        {settings.weightUnit} · {settings.distanceUnit}
      </span>
      <GearIcon />
    </Link>
  )
}

export function WorkoutShell({ children }: { children: ReactNode }) {
  // No rubber-band bounce past the top or bottom while in this app, and a dark page behind it.
  useEffect(() => {
    const root = document.documentElement
    const body = document.body
    // Only suppress bounce at the viewport. The site's overflow-x rule makes
    // body a scroll container, so blocking chaining there swallows wheel input.
    const before = [root.style.overscrollBehaviorY, root.style.background, body.style.background]
    root.style.overscrollBehaviorY = 'none'
    // dark behind Safari's bars too, not the site's light page colour
    root.style.background = '#07080c'
    body.style.background = '#07080c'
    return () => {
      root.style.overscrollBehaviorY = before[0]
      root.style.background = before[1]
      body.style.background = before[2]
    }
  }, [])
  return (
    <div className={s.shell}>
      <div className={s.topRow}>
        <Nav />
        <SettingsBadge />
      </div>
      <div className={s.content}><SyncStatus />{children}</div>
    </div>
  )
}

export { SettingsProvider }
