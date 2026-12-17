'use client'

import { useCallback, useEffect, useState } from 'react'
import { addDays, localDay, relativeDayName } from '../lib/dates'
import type { RecordHit, RecordMap } from '../lib/records'
import type { Entry } from '../lib/schema'
import { PracticeCalendar } from './PracticeCalendar'
import { api } from './client'
import { EntryItem } from './EntryItem'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'

const WINDOW_DAYS = 30

export function HistoryPage() {
  const { settings } = useSettings()
  const [today] = useState(() => localDay())
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [records, setRecords] = useState<RecordMap>({})
  const [older, setOlder] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadWindow = useCallback(async (to: string, append: boolean) => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.list(addDays(to, -(WINDOW_DAYS - 1)), to)
      setEntries((old) => (append ? [...(old ?? []), ...res.entries] : res.entries))
      setRecords((old) => (append ? { ...old, ...(res.records ?? {}) } : res.records ?? {}))
      setOlder(res.older)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setEntries((old) => old ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadWindow(today, false)
  }, [loadWindow, today])

  // newest day first, entries inside a day newest first
  const days = new Map<string, Entry[]>()
  for (const e of [...(entries ?? [])].sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)))) {
    days.set(e.date, [...(days.get(e.date) ?? []), e])
  }

  const replace = (saved: Entry, hits: RecordHit[]) => {
    setEntries((old) => (old ?? []).map((x) => (x.id === saved.id ? saved : x)))
    setRecords((old) => ({ ...old, [saved.id]: hits }))
  }
  const drop = (id: string) => setEntries((old) => (old ?? []).filter((x) => x.id !== id))

  return (
    <div className={s.column}>
      <div className={s.pageHead}>
        <h1 className={s.h1}>历史</h1>
        <p className={s.sub}>点卡片右上角的 ⋯ 可以修改、换日期或删除</p>
      </div>
      <PracticeCalendar today={today} />
      {error && <p className={s.err}>没读出来：{error}</p>}
      {entries === null && <div className={s.skeleton} />}
      {entries?.length === 0 && !older && !error && (
        <div className={s.empty}>
          <p>还没有记录。</p>
        </div>
      )}
      {[...days.entries()].map(([day, list]) => (
        <section key={day} className={s.daySection}>
          <h2 className={s.dayTitle}>
            {relativeDayName(day, today)}
            <span className={s.muted}> · {list.length} 条</span>
          </h2>
          <div className={s.list}>
            {list.map((entry) => (
              <EntryItem key={entry.id} entry={entry} settings={settings} records={records[entry.id]} onSaved={replace} onDeleted={drop} />
            ))}
          </div>
        </section>
      ))}
      {older && (
        <button type="button" className={`${s.ghost} ${s.more}`} disabled={loading} onClick={() => loadWindow(older, true)}>
          {loading ? '读取中…' : '更早的记录'}
        </button>
      )}
    </div>
  )
}
