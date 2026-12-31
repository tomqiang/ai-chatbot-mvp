'use client'

import { ballsHit, groupSessions, totalMinutes, type Session } from '../lib/sessions'
import type { RecordHit, RecordMap } from '../lib/records'
import type { Entry, Settings } from '../lib/schema'
import { Repeat } from './Routines'
import { EntryItem } from './EntryItem'
import { SportChip } from './EntryView'
import { formatMinutes } from './format'
import { skiOfDay } from '../lib/ski'
import { skiTitle } from './SkiEditor'
import s from './workout.module.css'

// One day's records, put together by session: the same sport on the same day,
// saved within a few hours of each other, shows as one card. A gym workout
// saved one exercise at a time, or a bouldering day saved one route per photo,
// reads as a single session.

function clock(e: Entry): string {
  const d = new Date(e.createdAt)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

// "5 个动作 · 18 组", "6 条 · 完成 4", "120 球"
function summary(session: Session): string {
  const ski = session.sport === 'ski' && skiOfDay(session.entries)
  if (ski) return `${skiTitle(ski.ski, totalMinutes(session.entries))}（同一天的几条，趟数只算一次）`
  const parts: string[] = []
  if (session.sport === 'gym') {
    const names = new Set<string>()
    let sets = 0
    for (const e of session.entries) {
      if (e.sport !== 'gym') continue
      names.add(e.gym.exercise)
      if (!e.gym.session) sets += e.gym.sets.length
    }
    parts.push(`${names.size} 个动作`)
    if (sets > 0) parts.push(`${sets} 组`)
  } else if (session.sport === 'climb') {
    let routes = 0
    let sent = 0
    for (const e of session.entries) {
      if (e.sport !== 'climb') continue
      routes += e.climb.problems.length
      sent += e.climb.problems.filter((p) => p.sent).length
    }
    if (routes > 0) parts.push(`${routes} 条`, `完成 ${sent}`)
  } else {
    const balls = ballsHit(session.entries)
    const clubs = new Set<string>()
    let rounds = 0
    for (const e of session.entries) {
      if (e.sport !== 'golf') continue
      const g = e.golf
      if (g.mode === 'range') {
        clubs.add(g.club)
      } else if (g.mode === 'session') {
        g.clubs.forEach((c) => clubs.add(c))
      } else {
        rounds += 1
      }
    }
    if (rounds > 0) parts.push(`下场 ${rounds} 次`)
    if (clubs.size > 0) parts.push(`${clubs.size} 支杆`)
    if (balls > 0) parts.push(`${balls} 球`)
  }
  const minutes = totalMinutes(session.entries)
  const time = formatMinutes(minutes)
  if (time) parts.push(time)
  return parts.join(' · ')
}

export function SessionList({
  entries,
  settings,
  records,
  onSaved,
  onDeleted,
  repeat=false,
}: {
  entries: Entry[]
  settings: Settings
  repeat?: boolean
  records: RecordMap
  onSaved: (e: Entry, hits: RecordHit[]) => void
  onDeleted: (id: string) => void
}) {
  return (
    <div className={s.list}>
      {groupSessions(entries).map((session) => {
        if (session.entries.length === 1 && (!repeat || !session.entries.some(e=>e.sport==='gym' && !e.gym.session))) {
          const e = session.entries[0]
          return <EntryItem key={e.id} entry={e} settings={settings} records={records[e.id]} onSaved={onSaved} onDeleted={onDeleted} />
        }
        const first = session.entries[0]
        const last = session.entries[session.entries.length - 1]
        const from = clock(first)
        const to = clock(last)
        return (
          <section key={session.key} className={`${s.card} ${s.sessionCard}`}>
            <div className={s.cardHead}>
              <SportChip sport={session.sport} />
              {repeat && session.sport === 'gym' && <Repeat entries={session.entries}/>}
              <span className={s.meta}>{from === to ? from : `${from}–${to}`}</span>
            </div>
            <div className={s.sessionSummary}>{summary(session)}</div>
            <div className={s.sessionItems}>
              {session.entries.map((e) => (
                <EntryItem key={e.id} entry={e} settings={settings} records={records[e.id]} bare onSaved={onSaved} onDeleted={onDeleted} />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
