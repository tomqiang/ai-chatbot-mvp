'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import { duration, relativeDay, weekday } from '../lib/dates'
import { LOOK } from '../lib/look'
import type { Option } from '../lib/recommendations'
import type { Side, Versus } from '../lib/versus'
import { sportsApi, useCoach } from './CoachContext'
import { Dot, Shell } from './Shell'
import s from './coach.module.css'

interface Days {
  today: string
  days: Versus[]
  missing: string[]
}
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** 滑雪还是打球：选一天，两边摆在一起，建议在上面，决定自己做。 */
export function CompareView({ day }: { day: string | null }) {
  const { send, busy } = useCoach()
  const [data, setData] = useState<Days | null>(null)
  const [error, setError] = useState('')
  const [date, setDate] = useState(day)
  const load = useCallback(async () => {
    setError('')
    try {
      setData(await sportsApi<Days>('/api/sports/days'))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => void load(), [load])
  if (!data) return <Shell>{error ? <Trouble onRetry={() => void load()}>没读出来：{error}</Trouble> : <Loading>正在看这几天的天气和雪…</Loading>}</Shell>
  // 没指定就先看最近的周末
  const can = (d: Versus) => d.ski.can || d.golf.can
  const v = data.days.find((d) => d.date === date) ?? data.days.find((d) => [0, 6].includes(weekday(d.date)) && can(d)) ?? data.days.find(can) ?? data.days[0]

  async function plan(o: Option) {
    const ok = await send(
      { action: 'plan', coach: true, plan: { id: crypto.randomUUID(), date: v.date, start: o.start, minutes: o.minutes, kind: o.kind, title: o.title, focus: o.focus, note: '', course: o.course, holes: o.holes, area: o.area, skills: [], locked: false, status: 'planned', practice: null } },
      `排到${relativeDay(v.date, data!.today)}了。`
    )
    if (ok) await load()
  }
  const mine = v.planned.filter((p) => p.kind === 'ski' || p.kind === 'golf_round')
  return (
    <Shell look={LOOK[v.pick ?? 'custom']}>
      <h1 className={s.h1}>滑雪还是打球</h1>
      <div className={s.days} role="group" aria-label="选哪一天">
        {data.days.map((d) => (
          <button key={d.date} type="button" aria-pressed={d === v} onClick={() => setDate(d.date)}>
            <small>{d.date === data.today ? '今天' : WEEK[weekday(d.date)]}</small>
            <b>{Number(d.date.slice(8))}</b>
          </button>
        ))}
      </div>
      <p className={s.verdict}>{v.verdict}</p>
      {v.reasons.length > 0 && (
        <ul className={s.notes}>
          {v.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {data.missing.length > 0 && <p className={s.hint}>{data.missing.join('、')}这次没读出来。</p>}
      {mine.length > 0 && <p className={s.reasons}>这天已经排了{mine.map((p) => p.title).join('、')}。</p>}
      <div className={s.cols}>
        <Half side={v.ski} name="滑雪" busy={busy} planned={mine.some((p) => p.kind === 'ski')} plan={plan} />
        <Half side={v.golf} name="打球" busy={busy} planned={mine.some((p) => p.kind === 'golf_round')} plan={plan} />
      </div>
      {v.others.length > 0 && (
        <details className={s.more}>
          <summary>都不想去</summary>
          <ul className={s.rows}>
            {v.others.map((o) => (
              <li key={o.id} className={s.row}>
                <Dot kind={o.kind} />
                <span className={s.rowTwo}>
                  <b>{o.title}</b>
                  <small>{o.minutes ? duration(o.minutes) : ''}</small>
                </span>
                <button type="button" className={s.small} disabled={busy} onClick={() => void plan(o)}>
                  安排
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Shell>
  )
}

function Half({ side, name, busy, planned, plan }: { side: Side; name: string; busy: boolean; planned: boolean; plan: (o: Option) => Promise<void> }) {
  return (
    <section className={s.block}>
      <header>
        <h2 className={s.withDot}>
          <Dot kind={side.kind} size={32} />
          {name}
        </h2>
        <small>{side.can ? side.option!.sub : `去不了：${side.why}`}</small>
      </header>
      <table className={s.table}>
        <tbody>
          {side.facts.map((f) => (
            <tr key={f.name}>
              <th scope="row">{f.name}</th>
              <td>{f.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {side.confirm.length > 0 && <p className={s.hint}>{side.confirm.join('')}</p>}
      <div className={s.actions}>
        {side.option && (
          <button type="button" className={s.small} disabled={busy || planned} onClick={() => void plan(side.option!)}>
            {planned ? '已经排好' : `安排${name}`}
          </button>
        )}
        <Link href={side.kind === 'ski' ? '/apps/ski' : side.option?.course ? `/apps/golf#c/${side.option.course}` : '/apps/golf'} className={s.small}>
          {side.kind === 'ski' ? '看雪况' : '看球场'}
        </Link>
      </div>
    </section>
  )
}
