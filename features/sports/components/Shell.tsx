'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { CSSProperties, ReactNode } from 'react'
import { LOOK, type Look } from '../lib/look'
import { AppGlyph } from '@/shared/ui/AppGlyph'
import type { PlanKind, SportType } from '../lib/names'
import { useCoach } from './CoachContext'
import s from './coach.module.css'

const TABS = [
  { href: '/apps/workout/coach', label: '今日' },
  { href: '/apps/workout/coach/plan', label: '计划' },
  { href: '/apps/workout/coach/activity', label: '运动' },
  { href: '/apps/workout/coach/progress', label: '进步' },
  { href: '/apps/workout/coach/review', label: '复盘' },
]

export function Dot({ kind, hollow = false, size = 36, label }: { kind: PlanKind | SportType; hollow?: boolean; size?: number; label?: string }) {
  const look = LOOK[kind]
  return (
    <span className={hollow ? s.dotHollow : s.dot} style={{ '--tint': look.tint, width: size, height: size } as CSSProperties} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <AppGlyph id={look.icon} size={Math.round(size * 0.55)} />
    </span>
  )
}

export function Shell({ look, tall = false, children }: { look?: Look; tall?: boolean; children: ReactNode }) {
  const path = usePathname()
  const { note } = useCoach()
  return (
    <div className={s.page} style={{ '--app': look?.tint, '--deep': look?.deep } as CSSProperties}>
      <div className={tall ? s.wash : `${s.wash} ${s.washLow}`} aria-hidden="true" />
      <div className={s.wrap}>
        <nav className={s.tabs} aria-label="运动教练">
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} className={path === t.href ? s.tabOn : s.tab} aria-current={path === t.href ? 'page' : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
        {children}
      </div>
      <p className={`${s.toast} ${note ? s.toastOn : ''} ${note?.bad ? s.toastBad : ''}`} role={note?.bad ? 'alert' : 'status'}>
        {note?.text}
      </p>
    </div>
  )
}
