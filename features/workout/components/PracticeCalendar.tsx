'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { CalendarDay } from '../lib/calendar'
import { SPORTS, sportColor, sportName } from '../lib/constants'
import { addDays, formatDay, weekStart } from '../lib/dates'
import { api } from './client'
import s from './workout.module.css'

const WEEKS = 53
const ROW_NAMES = ['一', '', '三', '', '五', '', '日']

// One square per day, a column per week (Monday on top), coloured by sport.
export function PracticeCalendar({ today }: { today: string }) {
  const first = addDays(weekStart(today), -7 * (WEEKS - 1))
  const [days, setDays] = useState<Map<string, CalendarDay> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    api
      .calendar(first, today)
      .then((res) => {
        if (!cancelled) setDays(new Map(res.days.map((d) => [d.date, d])))
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
    }
  }, [first, today])

  // start scrolled to the newest week on narrow screens
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [days])

  if (error) return <p className={s.err}>练习日历没读出来：{error}</p>

  const weeks: string[][] = []
  for (let w = 0; w < WEEKS; w++) {
    const monday = addDays(first, w * 7)
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)))
  }
  const active = days ? [...days.values()].filter((d) => d.date >= addDays(today, -27)).length : 0

  return (
    <section className={s.calendarCard}>
      <div className={s.calendarHead}>
        <span>练习日历</span>
        <span className={s.muted}>{days ? `最近 4 周练了 ${active} 天` : ''}</span>
      </div>
      <div className={s.calendarScroll} ref={scroller}>
        <div className={s.calendarGrid}>
          <div className={s.calendarRows}>
            <span />
            {ROW_NAMES.map((name, i) => (
              <span key={i}>{name}</span>
            ))}
          </div>
          {weeks.map((week, w) => {
            const monthStart = week.find((d) => d.endsWith('-01'))
            const label = w === 0 || monthStart ? `${Number((monthStart ?? week[0]).slice(5, 7))}月` : ''
            return (
              <div key={week[0]} className={s.calendarWeek}>
                <span className={s.calendarMonth}>{label}</span>
                {week.map((day) => {
                  if (day > today) return <span key={day} className={s.dayCellFuture} />
                  const info = days?.get(day)
                  const colors = info?.sports.map(sportColor) ?? []
                  const style: CSSProperties | undefined =
                    colors.length === 0
                      ? undefined
                      : colors.length === 1
                        ? { background: colors[0] }
                        : { background: `linear-gradient(135deg, ${colors.map((c, i) => `${c} ${(i * 100) / colors.length}% ${((i + 1) * 100) / colors.length}%`).join(', ')})` }
                  const title = info
                    ? `${formatDay(day)}：${info.sports.map(sportName).join('、')}，${info.count} 条`
                    : `${formatDay(day)}：没练`
                  return <span key={day} className={`${s.dayCell} ${day === today ? s.dayToday : ''}`} style={style} title={title} />
                })}
              </div>
            )
          })}
        </div>
      </div>
      <div className={s.calendarLegend}>
        {SPORTS.map((sp) => (
          <span key={sp.id}>
            <i style={{ background: sp.color }} />
            {sp.name}
          </span>
        ))}
      </div>
    </section>
  )
}
