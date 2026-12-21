'use client'

import { useEffect, useState } from 'react'
import { monthGrid, monthStart, practiceStats, type CalendarDay } from '../lib/calendar'
import { SPORTS, sportColor, sportName, type Sport } from '../lib/constants'
import { formatDay } from '../lib/dates'
import { api } from './client'
import c from './calendar.module.css'

interface CalendarProps {
  today: string
  selected: string | null
  onSelect: (date: string | null) => void
  onPeriod: (period: string) => void
  sport: Sport | null
  onSport: (sport: Sport | null) => void
  revision: number
}

const weekdays = ['一', '二', '三', '四', '五', '六', '日']

function Mark({ sports }: { sports: Sport[] }) {
  return (
    <span className={c.mark} aria-hidden="true">
      {sports.map(id => <i key={id} style={{ background: sportColor(id) }} />)}
    </span>
  )
}

export function PracticeCalendar({ today, selected, onSelect, onPeriod, sport, onSport, revision }: CalendarProps) {
  const [month, setMonth] = useState(() => monthStart(today))
  const [annual, setAnnual] = useState(false)
  const [days, setDays] = useState<CalendarDay[] | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const year = month.slice(0, 4)
  const current = monthStart(today)

  useEffect(() => {
    let cancelled = false
    setError('')
    setDays(null)
    api.calendar(year + '-01-01', year === today.slice(0, 4) ? today : year + '-12-31')
      .then(res => {
        if (!cancelled) setDays(res.days)
      })
      .catch(e => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    return () => { cancelled = true }
  }, [year, today, revision, retry])

  const period = annual ? year : month.slice(0, 7)
  const visible = (days ?? []).filter(day => day.date.startsWith(period))
  const { active, longest } = practiceStats(visible, sport)
  const byDate = new Map(visible.map(day => [day.date, day]))
  function sportsOn(date: string): Sport[] {
    const sports = byDate.get(date)?.sports ?? []
    return sport ? sports.filter(id => id === sport) : sports
  }

  function navigate(date: string, showYear: boolean) {
    const next = date > current ? current : date
    setMonth(next)
    setAnnual(showYear)
    onPeriod(next.slice(0, showYear ? 4 : 7))
    onSelect(null)
  }

  const step = annual ? 12 : 1
  const unit = annual ? '年' : '个月'
  const label = annual ? year + ' 年' : year + '年' + Number(month.slice(5, 7)) + '月'
  return (
    <section className={c.card} aria-label="练习日历">
      <div className={c.row}>
        <div className={c.paging}>
          <button type="button" aria-label={'上一' + unit} onClick={() => navigate(monthStart(month, -step), annual)}>‹</button>
          <strong aria-live="polite">{label}</strong>
          <button type="button" aria-label={'下一' + unit} disabled={today.startsWith(period)}
            onClick={() => navigate(monthStart(month, step), annual)}>›</button>
        </div>
        <div className={c.switch}>
          <button type="button" aria-pressed={!annual} onClick={() => annual && navigate(month, false)}>月历</button>
          <button type="button" aria-pressed={annual} onClick={() => !annual && navigate(month, true)}>全年</button>
        </div>
      </div>
      <div className={c.row}>
        <span className={c.stats} aria-live="polite">
          {error ? '日历读取失败' : !days ? '读取中…' : <>
            {sport ? sportName(sport) : '练习'} <b>{active}</b> 天　最长连续 <b>{longest}</b> 天
          </>}
        </span>
        {error ? <button type="button" className={c.link} title={error} onClick={() => setRetry(n => n + 1)}>重试</button>
          : <button type="button" className={c.link} onClick={() => { navigate(current, false); onSelect(today) }}>今天</button>}
      </div>
      {annual ? (
        <div className={c.year}>
          {Array.from({ length: 12 }, (_, i) => {
            const start = monthStart(year + '-01-01', i)
            const prefix = start.slice(0, 7)
            const count = visible.filter(day => day.date.startsWith(prefix) && (!sport || day.sports.includes(sport))).length
            return (
              <button type="button" key={start} disabled={start > today} onClick={() => navigate(start, false)}
                aria-label={i + 1 + '月，' + count + '天，查看月历'}>
                <span>{i + 1}月 <small>{days && start <= today && count + '天'}</small></span>
                <span className={c.mini}>
                  {monthGrid(start).map((day, j) => day && day <= today
                    ? <Mark key={day} sports={sportsOn(day)} /> : <span key={j} />)}
                </span>
              </button>
            )
          })}
        </div>
      ) : (
        <div className={c.grid}>
          {weekdays.map(name => <span key={name}>{name}</span>)}
          {monthGrid(month).map((day, i) => {
            if (!day) return <span key={i} />
            const sports = sportsOn(day)
            const description = day > today ? '未来日期' : !days ? '' : sports.length ? sports.map(sportName).join('、') : '暂无记录'
            const title = formatDay(day) + ' ' + description
            return (
              <button type="button" key={day} disabled={day > today} aria-label={title} title={title}
                aria-current={day === today ? 'date' : undefined} aria-pressed={selected === day}
                data-active={sports.length > 0} onClick={() => onSelect(selected === day ? null : day)}>
                {Number(day.slice(-2))}
                {!!sports.length && <Mark sports={sports} />}
              </button>
            )
          })}
        </div>
      )}
      <div className={c.filters} role="group" aria-label="按运动筛选日历和记录">
        <button type="button" aria-pressed={!sport} onClick={() => onSport(null)}>全部</button>
        {SPORTS.map(sp => (
          <button type="button" key={sp.id} aria-pressed={sport === sp.id}
            onClick={() => onSport(sport === sp.id ? null : sp.id)}>
            <i style={{ background: sp.color }} />{sp.name}
          </button>
        ))}
      </div>
    </section>
  )
}
