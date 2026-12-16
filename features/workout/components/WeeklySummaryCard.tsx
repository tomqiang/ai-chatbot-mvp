'use client'

import { useEffect, useState } from 'react'
import { addDays, formatDay, weekStart } from '../lib/dates'
import type { Entry } from '../lib/schema'
import { api } from './client'
import { MuscleMap } from './MuscleMap'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'

// Last week's AI summary at the top of the log page. It is written once, the
// first time the page opens in a new week, and saved; nothing shows for a
// week with no records.
export function WeeklySummaryCard({ today }: { today: string }) {
  const week = addDays(weekStart(today), -7)
  const hideKey = `workout-summary-hidden:${week}`
  const [text, setText] = useState<string | null>(null)
  const [hidden, setHidden] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const { settings } = useSettings()

  useEffect(() => {
    setHidden(window.localStorage.getItem(hideKey) === '1')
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
  }, [week, hideKey])

  if (!text && !error) return null
  const range = `${formatDay(week, false)}–${formatDay(addDays(week, 6), false)}`

  if (hidden) {
    return (
      <button
        type="button"
        className={s.summaryCollapsed}
        onClick={() => {
          window.localStorage.removeItem(hideKey)
          setHidden(false)
        }}
      >
        上周小结 · {range}
      </button>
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
      <MuscleMap entries={entries} settings={settings} />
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
          onClick={() => {
            window.localStorage.setItem(hideKey, '1')
            setHidden(true)
          }}
        >
          收起
        </button>
      </div>
    </section>
  )
}
