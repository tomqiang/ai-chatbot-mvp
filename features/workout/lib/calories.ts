import type { Sport } from './constants'
import type { Entry } from './schema'
import { groupSessions, totalMinutes } from './sessions'

// Calories burned, estimated in code (no AI): MET × body weight (kg) × hours.
// MET values from the 2024 Adult Compendium of Physical Activities:
//   gym      3.5  (02054 resistance training, multiple exercises, rests included)
//   climbing 5.8  (15537 rock climbing, low-to-moderate difficulty; bouldering is mostly rests)
//   golf     4.5  on a course (15255 golf, general), 3.5 at the range (15270)
//   skiing   3.5  a whole outing, lift rides and queues included (kept as it was before 滑雪 had its own row)
// How long: the time said or timed for a session. Without one, a climbing or
// golf session counts 1 hour, and gym counts 3 minutes a set (1 hour for a
// record that only says what was trained).

export const MET = { gym: 3.5, climb: 5.8, golfCourse: 4.5, golfRange: 3.5, ski: 3.5 } as const
const MIN_PER_SET = 3
const DEFAULT_MIN = 60

export interface Burn {
  total: number // kcal, rounded
  bySport: Record<Sport, number>
  guessed: number // sessions with no time said
}

function sessionMinutes(entries: Entry[]): { minutes: number; guessed: boolean } {
  const said = totalMinutes(entries)
  if (said > 0) return { minutes: said, guessed: false }
  if (entries[0].sport !== 'gym') return { minutes: DEFAULT_MIN, guessed: true }
  let minutes = 0
  for (const e of entries) {
    if (e.sport !== 'gym') continue
    minutes += e.gym.session || !e.gym.sets.length ? DEFAULT_MIN : e.gym.sets.length * MIN_PER_SET
  }
  return { minutes, guessed: true }
}

function sessionMet(entries: Entry[]): number {
  const first = entries[0]
  if (first.sport === 'climb') return MET.climb
  if (first.sport === 'golf') return entries.some((e) => e.sport === 'golf' && e.golf.mode === 'round') ? MET.golfCourse : MET.golfRange
  if (first.sport === 'ski') return MET.ski
  return MET.gym
}

export function burn(entries: Entry[], kg: number): Burn {
  const bySport: Record<Sport, number> = { gym: 0, golf: 0, climb: 0, ski: 0 }
  let guessed = 0
  for (const session of groupSessions(entries)) {
    const { minutes, guessed: g } = sessionMinutes(session.entries)
    if (g) guessed++
    bySport[session.sport] += sessionMet(session.entries) * kg * (minutes / 60)
  }
  for (const k of Object.keys(bySport) as Sport[]) bySport[k] = Math.round(bySport[k])
  return { total: bySport.gym + bySport.golf + bySport.climb + bySport.ski, bySport, guessed }
}

// The body weight in kg for a day: the latest on or before it, or else the
// first one after it (so weeks before the first weigh-in still get a number).
export function weightOn(rows: { date: string; kg: number | null }[] | undefined, day: string): number | null {
  const withKg = (rows ?? []).filter((r): r is { date: string; kg: number } => r.kg !== null).sort((a, b) => a.date.localeCompare(b.date))
  const before = withKg.filter((r) => r.date <= day).at(-1)
  return (before ?? withKg[0])?.kg ?? null
}
