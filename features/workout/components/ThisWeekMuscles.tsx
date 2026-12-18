'use client'

import { useEffect, useMemo, useState } from 'react'
import { MUSCLES } from '../lib/constants'
import { addDays, weekStart } from '../lib/dates'
import { MUSCLE_AREAS, muscleWeek } from '../lib/muscles'
import type { Entry } from '../lib/schema'
import { api, cached } from './client'
import { BurnLine } from './Body'
import { MuscleMap } from './MuscleMap'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'

const NONE: Entry[] = []

// One line on the log page for the week so far: how many muscles got work and
// which body areas haven't been trained yet. Tap it for the full body diagram.
// Today's records come from the page, so a new save shows straight away.
export function ThisWeekMuscles({ today, todayEntries }: { today: string; todayEntries: Entry[] | null }) {
  const { settings } = useSettings()
  const start = weekStart(today)
  const [earlier, setEarlier] = useState<Entry[] | null>(() => (start === today ? [] : cached.list(start, addDays(today, -1))?.entries ?? null))
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (start === today) {
      setEarlier([])
      return
    }
    let cancelled = false
    api
      .list(start, addDays(today, -1))
      .then((res) => {
        if (!cancelled) setEarlier(res.entries)
      })
      .catch(() => {
        if (!cancelled) setEarlier([])
      })
    return () => {
      cancelled = true
    }
  }, [start, today])

  const todays = todayEntries ?? NONE
  const entries = useMemo(() => [...(earlier ?? []), ...todays], [earlier, todays])
  const week = useMemo(() => muscleWeek(entries, settings), [entries, settings])

  if (earlier === null || todayEntries === null) return null

  const days = new Set(entries.map((e) => e.date)).size
  const empty = week.trained === 0 && week.unmapped.length === 0
  const missedAreas = MUSCLE_AREAS.filter((a) => a.ids.every((id) => week.sets[id] === 0)).map((a) => a.name)

  if (empty) {
    return (
      <div className={s.weekStrip}>
        <div className={s.weekStripHead}>
          <span className={s.weekStripTitle}>这周</span>
          <span className={s.muted}>{days > 0 ? `练了 ${days} 天，还没有能算肌肉的记录` : '还没练'}</span>
        </div>
        <BurnLine entries={entries} day={today} label="这周" />
      </div>
    )
  }

  return (
    <section className={`${s.weekStrip} ${open ? s.weekStripOpen : ''}`}>
      <button type="button" className={s.weekStripHead} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={s.weekStripTitle}>这周</span>
        <span className={s.weekStripMeta}>
          练了 {days} 天 · {week.trained}/{MUSCLES.length} 块
        </span>
        <span className={s.weekStripMore}>{open ? '收起' : '人体图'}</span>
        <span className={`${s.weekStripLine} ${missedAreas.length ? s.weekStripWarn : s.weekStripGood}`}>
          {missedAreas.length ? `还没练：${missedAreas.join('、')}` : '腿、胸、背、肩、手臂、核心都练到了'}
        </span>
      </button>
      <BurnLine entries={entries} day={today} label="这周" />
      {open && <MuscleMap entries={entries} settings={settings} title="这周练到的肌肉" period="这周" />}
    </section>
  )
}
