'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import { duration, relativeDay } from '../lib/dates'
import type { SportType } from '../lib/names'
import { useCoach } from './CoachContext'
import { Dot, Shell } from './Shell'
import s from './coach.module.css'

const FILTERS: { id: string; name: string; has: SportType[] }[] = [
  { id: 'all', name: '全部', has: [] },
  { id: 'golf', name: '高尔夫', has: ['golf_round', 'golf_range', 'golf_practice'] },
  { id: 'ski', name: '滑雪', has: ['ski'] },
  { id: 'gym', name: '健身', has: ['gym'] },
  { id: 'climb', name: '抱石', has: ['climbing'] },
  { id: 'swing', name: '挥杆', has: ['swing_analysis'] },
]

/** 最近 30 天，四个 app 里的记录排成一条线。点一条回到原来的记录。 */
export function ActivityView() {
  const { data, error, reload } = useCoach()
  const [filter, setFilter] = useState('all')
  if (!data) return <Shell>{error ? <Trouble onRetry={() => void reload()}>没读出来：{error}</Trouble> : <Loading />}</Shell>
  const f = FILTERS.find((x) => x.id === filter)!
  const list = data.recent.filter((a) => !f.has.length || f.has.includes(a.sport))
  const days = [...new Set(list.map((a) => a.date))]
  const shown = FILTERS.filter((x) => !x.has.length || data.recent.some((a) => x.has.includes(a.sport)))
  const minutes = list.reduce((n, a) => n + (a.minutes ?? 0), 0)
  return (
    <Shell>
      <h1 className={s.h1}>最近 30 天</h1>
      {data.missing.length > 0 && <p className={s.hint}>{data.missing.join('、')}这次没读出来。</p>}
      {data.recent.length === 0 ? (
        <p className={s.hint}>这 30 天还没有记录。健身、打球、滑雪、挥杆各自在自己的 app 里记，这里会自动排好。</p>
      ) : (
        <>
          {shown.length > 2 && (
            <div className={s.chips} role="group" aria-label="看哪种运动">
              {shown.map((x) => (
                <button key={x.id} type="button" aria-pressed={filter === x.id} onClick={() => setFilter(x.id)}>
                  {x.name}
                </button>
              ))}
            </div>
          )}
          <p className={s.sum}>
            {list.length} 次{minutes > 0 && `，有时长的加起来 ${duration(minutes)}`}
          </p>
          {days.map((day) => (
            <section key={day} className={s.block}>
              <header>
                <h2>{relativeDay(day, data.today.date)}</h2>
              </header>
              <ul className={s.rows}>
                {list
                  .filter((a) => a.date === day)
                  .map((a) => (
                    <li key={a.key}>
                      <Link href={a.href} className={s.row}>
                        <Dot kind={a.sport} size={36} />
                        <span className={s.rowTwo}>
                          <b>{a.title}</b>
                          <small>{[a.detail, a.linked.length ? `${a.linked.length} 组挥杆` : '', a.plan ? '计划里的' : ''].filter(Boolean).join('，')}</small>
                        </span>
                        <span className={s.rowEnd}>
                          <small>{a.minutes ? duration(a.minutes) : ''}</small>
                        </span>
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </Shell>
  )
}
