'use client'

import Link from 'next/link'
import { shortDay, toMinutes, weekdayName } from '../lib/dates'
import type { ProgressRow, WeekDay } from '../lib/load'
import { KIND_NAME, type SportType } from '../lib/names'
import { Dot } from './Shell'
import s from './coach.module.css'

/** 9 点到 21 点那条线。 */
export function DayBar({ from, until, label, now }: { from: string; until: string; label: string; now: string | null }) {
  const a = 9 * 60
  const b = 21 * 60
  const at = (t: string) => ((Math.min(b, Math.max(a, toMinutes(t))) - a) / (b - a)) * 100
  const left = at(from)
  const showNow = now !== null && toMinutes(now) >= a && toMinutes(now) <= b
  return (
    <div className={s.bar} role="img" aria-label={`${label}，${from} 到 ${until}`}>
      <div className={s.track}>
        <i style={{ left: `${left}%`, width: `${Math.max(2, at(until) - left)}%` }} />
        {showNow && <b style={{ left: `${at(now)}%` }} />}
      </div>
      <div className={s.ticks} aria-hidden="true">
        <span>9:00</span>
        <strong>{label}</strong>
        <span>21:00</span>
      </div>
    </div>
  )
}

const LETTERS = ['一', '二', '三', '四', '五', '六', '日']

export function Week({ week, today }: { week: WeekDay[]; today: string }) {
  return (
    <ol className={s.week}>
      {week.map((d, i) => {
        const main = d.sports.find((x) => x.done) ?? d.sports[0]
        const names = d.sports.map((x) => `${KIND_NAME[x.sport]}${x.done ? '' : '（计划）'}`).join('、')
        return (
          <li key={d.date} className={d.date === today ? s.weekToday : ''} title={names || undefined}>
            <span>{LETTERS[i]}</span>
            {main ? <Dot kind={main.sport} hollow={!main.done} label={`${weekdayName(d.date)}${names}`} /> : <span className={s.dotNone} role="img" aria-label={`${weekdayName(d.date)}没有`} />}
            {d.sports.length > 1 && <em aria-hidden="true">+{d.sports.length - 1}</em>}
          </li>
        )
      })}
    </ol>
  )
}

const ROW_KIND: Record<ProgressRow['id'], SportType> = { golf: 'golf_round', swing: 'swing_analysis', ski: 'ski', gym: 'gym', climb: 'climbing' }

export function Progress({ rows }: { rows: ProgressRow[] }) {
  return (
    <ul className={s.rows}>
      {rows.map((r) => (
        <li key={r.id}>
          <Link href={r.href} className={s.row}>
            <Dot kind={ROW_KIND[r.id]} size={28} />
            <span className={s.rowMain}>
              <b>{r.name}</b> <small>{r.what}</small>
            </span>
            <span className={s.rowEnd}>
              <b>{r.value}</b> {r.note && <small>{r.note}</small>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export const dateLine = (day: string) => `${shortDay(day)} ${weekdayName(day)}`
