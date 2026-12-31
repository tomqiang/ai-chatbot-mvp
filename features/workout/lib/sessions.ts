import type { Sport } from './constants'
import { sportOf } from './kind'
import type { Entry } from './schema'

const GAP_MS = 3 * 60 * 60 * 1000

export interface Session {
  key: string
  sport: Sport
  entries: Entry[] // oldest first, the order things were done
}

const at = (e: Entry) => {
  const t = new Date(e.createdAt).getTime()
  return Number.isNaN(t) ? 0 : t
}

// 滑雪一天算一次：滑雪日记本来就是一天一份，隔多久记的都放在一起。
export function groupSessions(entries: Entry[]): Session[] {
  const sorted = [...entries].sort((a, b) => at(a) - at(b))
  const open = new Map<string, Session>()
  const out: Session[] = []
  for (const e of sorted) {
    const sport = sportOf(e)
    const cur = open.get(sport)
    const last = cur?.entries[cur.entries.length - 1]
    if (cur && last && last.date === e.date && (sport === 'ski' || at(e) - at(last) <= GAP_MS)) {
      cur.entries.push(e)
      continue
    }
    const next: Session = { key: e.id, sport, entries: [e] }
    open.set(sport, next)
    out.push(next)
  }
  // newest session first, like the rest of the page
  return out.sort((a, b) => at(b.entries[b.entries.length - 1]) - at(a.entries[a.entries.length - 1]))
}

/**
 * 一共练了多少分钟。同一天的滑雪，连着滑雪日记的那条已经是全天的数，
 * 另外手打过的「滑雪」不再加一遍。
 */
export function totalMinutes(entries: Entry[]): number {
  const diary = new Set(entries.flatMap((e) => (e.sport === 'ski' && e.diary ? [e.date] : [])))
  return entries.reduce((n, e) => n + (e.sport === 'ski' && !e.diary && diary.has(e.date) ? 0 : (e.minutes ?? 0)), 0)
}

// Detailed shots are samples from the bucket. A total cannot be smaller
// than the number of measured shots. Count separate visits separately.
export function ballsHit(entries: Entry[]): number {
  const byDate = new Map<string, Entry[]>()
  for (const e of entries) {
    if (e.sport !== 'golf') continue
    const day = byDate.get(e.date) ?? []
    day.push(e)
    byDate.set(e.date, day)
  }
  let total = 0
  for (const day of byDate.values()) {
    for (const session of groupSessions(day)) {
      let reported = 0
      let measured = 0
      for (const e of session.entries) {
        if (e.sport !== 'golf') continue
        if (e.golf.mode === 'range') measured += e.golf.shots.length
        if (e.golf.mode === 'session') reported += e.golf.balls ?? 0
      }
      total += Math.max(reported, measured)
    }
  }
  return total
}
