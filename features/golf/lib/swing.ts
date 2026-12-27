import type { Session, SwingLog } from '@/features/swing/lib/storage'

// 挥杆分析里最近一次的顶点升高，和同一支杆、同一个机位的上一次比。
export interface SwingNote {
  date: string
  club: string
  count: number
  rise: number
  before: { date: string; rise: number } | null
}

function median(session: Session): number | null {
  const list = session.swings.filter((s) => !s.doubt && s.riseTop !== null).map((s) => s.riseTop as number)
  if (!list.length) return null
  list.sort((a, b) => a - b)
  const mid = list.length >> 1
  return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2
}

export function lastSwing(log: SwingLog): SwingNote | null {
  const sessions = [...log.sessions].sort((a, b) => b.date.localeCompare(a.date))
  for (const [i, s] of sessions.entries()) {
    const rise = median(s)
    if (rise === null) continue
    for (const old of sessions.slice(i + 1)) {
      const was = old.club === s.club && old.view === s.view && old.date < s.date ? median(old) : null
      if (was !== null) return { date: s.date, club: s.club, count: s.swings.length, rise, before: { date: old.date, rise: was } }
    }
    return { date: s.date, club: s.club, count: s.swings.length, rise, before: null }
  }
  return null
}
