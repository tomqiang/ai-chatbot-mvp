'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { addDays } from '../lib/dates'
import { pickToday } from '../lib/pick'
import type { Entry } from '../lib/schema'
import { api, cached } from './client'
import { draftKey, repeatKey } from './Routines'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'

const NONE: Entry[] = []

// 今天练什么 on the log page: the areas trained least this week and the
// exercises done most for them, with weights from the log. One tap starts the
// workout with them. No AI. Hidden once a gym workout is under way or done today.
export function TodayPickCard({ today, todayEntries, active }: { today: string; todayEntries: Entry[] | null; active: boolean }) {
  const { owner, settings } = useSettings()
  const router = useRouter()
  const from = addDays(today, -56)
  const to = addDays(today, -1)
  const [earlier, setEarlier] = useState<Entry[] | null>(() => cached.list(from, to)?.entries ?? null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    api
      .list(from, to)
      .then((res) => {
        if (!cancelled) setEarlier(res.entries)
      })
      .catch(() => {
        if (!cancelled) setEarlier((old) => old ?? [])
      })
    return () => {
      cancelled = true
    }
  }, [from, to])

  const todays = todayEntries ?? NONE
  const pick = useMemo(
    () => (earlier === null || todayEntries === null ? null : pickToday([...earlier, ...todays], settings, today)),
    [earlier, todayEntries, todays, settings, today]
  )

  const gymToday = todays.some((e) => e.sport === 'gym')
  if (!pick || !pick.moves.length || active || gymToday || !owner) return null

  const unit = pick.unit
  const amount = (w: number | null) => (w === null ? '自重' : `${w} ${unit}`)

  function start() {
    if (!pick) return
    try {
      if (localStorage.getItem(draftKey(owner))) {
        if (window.confirm('你还有训练在进行。先回去完成它？')) router.push('/apps/workout/live')
        return
      }
      const moves = pick.moves.map((m) => ({
        name: m.name,
        targets: Array.from({ length: Math.max(1, m.sets) }, () => ({ weight: m.weight, reps: m.reps })),
      }))
      sessionStorage.setItem(repeatKey(owner), JSON.stringify({ moves, unit, rest: 90 }))
      router.push('/apps/workout/live')
    } catch {
      setError('请允许本机存储后再试。')
    }
  }

  const why = pick.areas.map((a) => `${a.name} ${a.sets} 组`).join('、')

  return (
    <section className={`${s.weekStrip} ${open ? s.weekStripOpen : ''}`}>
      <div className={s.pickHead}>
        <button type="button" className={s.weekStripHead} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className={s.weekStripTitle}>今天练</span>
          <span className={s.weekStripMeta}>
            {pick.areas.map((a) => a.name).join('、')} · {pick.moves.length} 个动作
          </span>
          <span className={s.weekStripMore}>{open ? '收起' : '看看'}</span>
          <span className={s.weekStripLine}>这周{why}，练得最少</span>
        </button>
        <button type="button" className={s.pickStart} onClick={start}>
          开始
        </button>
      </div>
      {open && (
        <ul className={s.pickList}>
          {pick.moves.map((m) => (
            <li key={m.name}>
              <span className={s.pickName}>{m.name}</span>
              <span className={s.pickPlan}>
                {amount(m.weight)} × {m.reps ?? '?'} × {m.sets} 组
              </span>
              <span className={s.pickNote}>{m.note}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <p className={s.err}>{error}</p>}
    </section>
  )
}
