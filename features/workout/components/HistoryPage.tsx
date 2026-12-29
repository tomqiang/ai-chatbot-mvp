'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { monthStart } from '../lib/calendar'
import { sportName, type Sport } from '../lib/constants'
import { addDays, formatDay, localDay, parseDay, relativeDayName } from '../lib/dates'
import type { RecordHit, RecordMap } from '../lib/records'
import type { Entry } from '../lib/schema'
import { PracticeCalendar } from './PracticeCalendar'
import { api, cached } from './client'
import { WatchReports } from '@/features/watch/components/WatchReports'
import { SessionList } from './SessionList'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'
import c from './calendar.module.css'

const WINDOW_DAYS = 30

export function HistoryPage({ initialDay }: { initialDay?: string }) {
  const [today] = useState(() => localDay())
  const [selected, setSelected] = useState<string | null>(() =>
    initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay) && initialDay >= '1970-01-01' &&
    initialDay <= today && localDay(parseDay(initialDay)) === initialDay ? initialDay : null
  )
  const [period, setPeriod] = useState((selected ?? today).slice(0, 7))
  const [sport, setSport] = useState<Sport | null>(null)
  const [revision, setRevision] = useState(0)
  const listHead = useRef<HTMLDivElement>(null)
  const end = today.startsWith(period) ? today : period.length === 4
    ? period + '-12-31'
    : addDays(monthStart(period + '-01', 1), -1)
  const heading = selected ? formatDay(selected) : end === today ? '最近记录' : '截至 ' + end

  useEffect(() => {
    if (selected && window.matchMedia('(max-width: 859px)').matches) {
      listHead.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [selected])

  return (
    <div className={`${s.column} ${s.historyPage}`}>
      <div className={s.pageHead}>
        <h1 className={s.h1}>历史</h1>
        <p className={s.sub}>点日期查看当天记录，点运动筛选</p>
      </div>
      <div className={c.history}>
        <PracticeCalendar today={today} selected={selected} onSelect={setSelected} sport={sport}
          onPeriod={setPeriod} onSport={setSport} revision={revision} />
        <div>
          <div className={c.listHead} ref={listHead}>
            <h2 aria-live="polite">{heading}{sport && ' · ' + sportName(sport)}</h2>
            {selected && <button className={c.link} type="button" onClick={() => setSelected(null)}>全部日期</button>}
          </div>
          <HistoryList key={selected ?? 'through-' + end} today={today} end={end} selected={selected} sport={sport}
            onChange={() => setRevision(n => n + 1)} />
        </div>
      </div>
    </div>
  )
}

// A day outside the paginated history can be opened directly. Keying by date
// keeps a slow response for an earlier selection out of the current list.
function HistoryList({ today, end, selected, sport, onChange }: {
  today: string
  end: string
  selected: string | null
  sport: Sport | null
  onChange: () => void
}) {
  const { settings } = useSettings()
  // what this tab read last time, shown at once while it refreshes
  const from = selected ?? (end === today ? addDays(today, -(WINDOW_DAYS - 1)) : monthStart(end))
  const to = selected ?? end
  const [first] = useState(() => cached.list(from, to))
  const [entries, setEntries] = useState<Entry[] | null>(first?.entries ?? null)
  const [records, setRecords] = useState<RecordMap>(first?.records ?? {})
  const [older, setOlder] = useState<string | null>(first?.older ?? null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadWindow = useCallback(async (until: string, append: boolean) => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.list(append ? addDays(until, -(WINDOW_DAYS - 1)) : from, until)
      setEntries((old) => (append ? [...(old ?? []), ...res.entries] : res.entries))
      setRecords((old) => (append ? { ...old, ...(res.records ?? {}) } : res.records ?? {}))
      setOlder(res.older)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setEntries((old) => old ?? [])
    } finally {
      setLoading(false)
    }
  }, [from])

  useEffect(() => {
    void loadWindow(to, false)
  }, [loadWindow, to])

  // newest day first, entries inside a day newest first
  const days = new Map<string, Entry[]>()
  for (const e of [...(entries ?? [])].sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)))) {
    if ((sport && e.sport !== sport) || (selected && e.date !== selected) || e.date > to) continue
    days.set(e.date, [...(days.get(e.date) ?? []), e])
  }

  const replace = (saved: Entry, hits: RecordHit[]) => {
    setEntries((old) => (old ?? []).map((x) => (x.id === saved.id ? saved : x)))
    setRecords((old) => ({ ...old, [saved.id]: hits }))
    onChange()
  }
  const drop = (id: string) => {
    setEntries(old => (old ?? []).filter(x => x.id !== id))
    onChange()
  }

  return (
    <>
      {error && <p className={s.err}>没读出来：{error}</p>}
      {entries === null && <div className={s.skeleton} />}
      {entries && !days.size && !error && !loading && (
        <div className={s.empty}>
          <p>{selected ? '当天没有' : older ? '这段时间没有' : '还没有'}{sport && sportName(sport)}记录。</p>
        </div>
      )}
      {[...days.entries()].map(([day, list]) => (
        <section key={day} className={s.daySection}>
          {!selected && <h2 className={s.dayTitle}>
            {relativeDayName(day, today)}
            <span className={s.muted}> · {[...new Set(list.map((e) => sportName(e.sport)))].join('、')}</span>
          </h2>}
          <SessionList repeat entries={list} settings={settings} records={records} onSaved={replace} onDeleted={drop} />
          {selected && <WatchReports date={day} version={entries} />}
        </section>
      ))}
      {!selected && older && (
        <button type="button" className={`${s.ghost} ${s.more}`} disabled={loading} onClick={() => loadWindow(older, true)}>
          {loading ? '读取中…' : '更早的记录'}
        </button>
      )}
    </>
  )
}
