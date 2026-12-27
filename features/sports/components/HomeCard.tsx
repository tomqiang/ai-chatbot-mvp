'use client'

import Link from 'next/link'
import { useState, type CSSProperties } from 'react'
import { weekdayName } from '../lib/dates'
import type { Hero } from '../lib/hero'
import type { ProgressRow, WeekDay } from '../lib/load'
import { LOOK } from '../lib/look'
import { Progress, Week } from './Pieces'
import s from './coach.module.css'

/** 应用中心最上面那一块：今天做什么。点开看这周和最近进步。 */
export function HomeCard({ kind, title, sub, note, today, week, progress }: Pick<Hero, 'kind' | 'title' | 'sub' | 'note'> & { today: string; week: WeekDay[]; progress: ProgressRow[] }) {
  const [open, setOpen] = useState(false)
  const look = LOOK[kind]
  return (
    <section className={s.home} style={{ '--app': look.tint, '--deep': look.deep } as CSSProperties} aria-label="今天的运动建议">
      <div className={s.homeTop}>
        <p>
          今天 · {weekdayName(today)}
          {note && ` · ${note}`}
        </p>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? '收起' : '展开'}
          <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={open ? 'm2.5 7.5 3.5-3.5 3.5 3.5' : 'm2.5 4.5 3.5 3.5 3.5-3.5'} />
          </svg>
        </button>
      </div>
      <div className={s.homeMain}>
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        <Link href="/apps/workout/coach">看安排</Link>
      </div>
      {open && (
        <div className={s.homeMore}>
          <Week week={week} today={today} />
          {progress.length > 0 && <Progress rows={progress} />}
        </div>
      )}
    </section>
  )
}

export const HomeCardPlace = () => <div className={s.homePlace} aria-hidden="true" />
