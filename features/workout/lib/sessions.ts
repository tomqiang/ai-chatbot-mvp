import type { Sport } from './constants'
import { isSki } from './kind'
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

export function groupSessions(entries: Entry[]): Session[] {
  const sorted = [...entries].sort((a, b) => at(a) - at(b))
  // 滑雪在健身记录里也是健身条目，和力量训练不合成一次
  const kind = (e: Entry) => (isSki(e) ? 'ski' : e.sport)
  const open = new Map<string, Session>()
  const out: Session[] = []
  for (const e of sorted) {
    const cur = open.get(kind(e))
    const last = cur?.entries[cur.entries.length - 1]
    if (cur && last && last.date === e.date && at(e) - at(last) <= GAP_MS) {
      cur.entries.push(e)
      continue
    }
    const next: Session = { key: e.id, sport: e.sport, entries: [e] }
    open.set(kind(e), next)
    out.push(next)
  }
  // newest session first, like the rest of the page
  return out.sort((a, b) => at(b.entries[b.entries.length - 1]) - at(a.entries[a.entries.length - 1]))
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
