'use client'

import { accountKey } from '@/shared/lib/accountClient'
import { useEffect, useState } from 'react'
import { addDays, formatDay, weekStart } from '../lib/dates'
import type { Entry } from '../lib/schema'
import { api, cached } from './client'
import { BurnLine } from './Body'
import { MuscleMap } from './MuscleMap'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'

// Last week's AI summary on the log page. It is written once, the first time
// the page opens in a new week, and saved; nothing shows for a week with no
// records. It opens by itself the first time it is seen, then stays a single
// line that opens on a tap.
export function WeeklySummaryCard({ today }: { today: string }) {
  const week = addDays(weekStart(today), -7)
  const seenKey = `workout-summary-seen:${week}`
  const [text, setText] = useState<string | null>(() => cached.summary(week)?.text ?? null)
  const [hidden, setHidden] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [entries, setEntries] = useState<Entry[]>(() => cached.list(week, addDays(week, 6))?.entries ?? [])
  const { settings } = useSettings()

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(accountKey(seenKey))) {
        window.localStorage.setItem(accountKey(seenKey), '1')
        setHidden(false)
      }
    } catch {
      // private mode: it just starts folded
    }
    let cancelled = false
    api
      .summary(week)
      .then((res) => {
        if (!cancelled) setText(res.text)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    // the week's records, for the body diagram
    api
      .list(week, addDays(week, 6))
      .then((res) => {
        if (!cancelled) setEntries(res.entries)
      })
      .catch(() => {
        // the diagram just doesn't show
      })
    return () => {
      cancelled = true
    }
  }, [week, seenKey])

  if (!text && !error) return null
  const range = `${formatDay(week, false)}–${formatDay(addDays(week, 6), false)}`

  const days = new Set(entries.map((e) => e.date)).size

  if (hidden) {
    return (
      <div className={s.weekStrip}>
        <button type="button" className={s.weekStripHead} aria-expanded={false} onClick={() => setHidden(false)}>
          <span className={s.weekStripTitle}>上周小结</span>
          <span className={s.weekStripMeta}>
            {range}
            {days > 0 ? ` · 练了 ${days} 天` : ''}
          </span>
          <span className={s.weekStripMore}>展开</span>
        </button>
        <BurnLine entries={entries} day={addDays(week, 6)} label="上周" />
      </div>
    )
  }

  return (
    <section className={s.summaryCard}>
      <div className={s.summaryHead}>
        <span>上周小结</span>
        <span className={s.muted}>{range}</span>
      </div>
      {text && <p className={s.summaryText}>{text}</p>}
      {error && <p className={s.err}>{error}</p>}
      <BurnLine entries={entries} day={addDays(week, 6)} label="上周" />
      <MuscleMap entries={entries} settings={settings} title="上周练到的肌肉" period="上周" />
      <div className={s.summaryActions}>
        <button
          type="button"
          className={s.edit}
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              setText((await api.summary(week, true)).text)
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy ? '重新写…' : '重新写'}
        </button>
        <button
          type="button"
          className={s.edit}
          onClick={() => setHidden(true)}
        >
          收起
        </button>
      </div>
    </section>
  )
}
