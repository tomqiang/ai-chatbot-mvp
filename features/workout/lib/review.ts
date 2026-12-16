import { bestLevel, findGym, problemLevel, type Level } from './climb'
import { CLUBS, type Sport } from './constants'
import type { Entry, Settings } from './schema'
import { convertDistance, convertWeight, round } from './units'

// One month at a glance, worked out in code from the saved entries, compared
// with the month before.

export interface GymLine {
  exercise: string
  sessions: number
  top: { weight: number; reps: number | null } | null // heaviest set this month
  prevTop: number | null // heaviest weight last month
  volume: number
}

export interface ClubLine {
  club: string
  shots: number
  avg: number | null
  prevAvg: number | null
}

export interface LevelLine {
  label: string
  value: number
  sent: number
  total: number
}

export interface MonthReview {
  month: string // YYYY-MM
  days: number
  prevDays: number
  entries: number
  sportDays: Record<Sport, number>
  minutes: number
  balls: number
  dayMap: Record<string, Sport[]> // day -> sports done that day
  gym: GymLine[]
  golf: ClubLine[]
  rounds: { date: string; score: number | null; holes: 9 | 18 | null; course: string | null }[]
  climb: { sends: number; problems: number; best: Level | null; prevBest: Level | null; levels: LevelLine[] } | null
}

export function monthStart(month: string): string {
  return `${month}-01`
}

export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return `${month}-${String(last).padStart(2, '0')}`
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function inMonth(e: Entry, month: string): boolean {
  return e.date.startsWith(month + '-')
}

function distinctDays(entries: Entry[]): number {
  return new Set(entries.map((e) => e.date)).size
}

function heaviest(entries: Entry[], exercise: string, unit: Settings['weightUnit']): { weight: number; reps: number | null } | null {
  let top: { weight: number; reps: number | null } | null = null
  for (const e of entries) {
    if (e.sport !== 'gym' || e.gym.session || e.gym.exercise !== exercise) continue
    for (const set of e.gym.sets) {
      if (set.weight === null || set.weight <= 0) continue
      const w = round(convertWeight(set.weight, e.gym.weightUnit, unit))
      if (top === null || w > top.weight || (w === top.weight && (set.reps ?? 0) > (top.reps ?? 0))) top = { weight: w, reps: set.reps }
    }
  }
  return top
}

function carries(entries: Entry[], club: string, unit: Settings['distanceUnit']): number[] {
  const out: number[] = []
  for (const e of entries) {
    if (e.sport !== 'golf') continue
    const golf = e.golf
    if (golf.mode !== 'range' || golf.club !== club) continue
    for (const s of golf.shots) {
      if (s.carry !== null && s.carry > 0) out.push(convertDistance(s.carry, golf.distanceUnit, unit))
    }
  }
  return out
}

function avg(values: number[]): number | null {
  return values.length ? round(values.reduce((a, b) => a + b, 0) / values.length, 0) : null
}

function sentLevels(entries: Entry[], settings: Settings): Array<Level | null> {
  return entries.flatMap((e) =>
    e.sport === 'climb' ? e.climb.problems.filter((p) => p.sent === true).map((p) => problemLevel(p, findGym(settings, e.climb.gym))) : []
  )
}

export function monthReview(all: Entry[], settings: Settings, month: string): MonthReview {
  const prevMonth = shiftMonth(month, -1)
  const cur = all.filter((e) => inMonth(e, month))
  const prev = all.filter((e) => inMonth(e, prevMonth))
  const wUnit = settings.weightUnit
  const dUnit = settings.distanceUnit

  const dayMap: Record<string, Sport[]> = {}
  for (const e of cur) {
    const list = dayMap[e.date] ?? []
    if (!list.includes(e.sport)) list.push(e.sport)
    dayMap[e.date] = list
  }
  const sportDays: Record<Sport, number> = { gym: 0, golf: 0, climb: 0 }
  for (const sports of Object.values(dayMap)) for (const sp of sports) sportDays[sp]++

  // balls per day: a "100 球" session stands for the whole day; shots with
  // numbers only add up when no total was given
  const ballsByDay = new Map<string, { session: number; shots: number }>()
  for (const e of cur) {
    if (e.sport !== 'golf') continue
    const b = ballsByDay.get(e.date) ?? { session: 0, shots: 0 }
    if (e.golf.mode === 'session') b.session += e.golf.balls ?? 0
    if (e.golf.mode === 'range') b.shots += e.golf.shots.length
    ballsByDay.set(e.date, b)
  }
  const balls = [...ballsByDay.values()].reduce((n, b) => n + (b.session > 0 ? Math.max(b.session, b.shots) : b.shots), 0)

  const exercises = [...new Set(cur.flatMap((e) => (e.sport === 'gym' && !e.gym.session ? [e.gym.exercise] : [])))]
  const gym: GymLine[] = exercises
    .map((exercise) => {
      const mine = cur.filter((e) => e.sport === 'gym' && !e.gym.session && e.gym.exercise === exercise)
      let volume = 0
      for (const e of mine) {
        if (e.sport !== 'gym') continue
        for (const set of e.gym.sets) {
          if (set.weight !== null && set.reps !== null) volume += convertWeight(set.weight, e.gym.weightUnit, wUnit) * set.reps
        }
      }
      return {
        exercise,
        sessions: new Set(mine.map((e) => e.date)).size,
        top: heaviest(cur, exercise, wUnit),
        prevTop: heaviest(prev, exercise, wUnit)?.weight ?? null,
        volume: Math.round(volume),
      }
    })
    .sort((a, b) => b.sessions - a.sessions || b.volume - a.volume)

  const golf: ClubLine[] = CLUBS.flatMap((club) => {
    const now = carries(cur, club, dUnit)
    if (now.length === 0) return []
    return [{ club, shots: now.length, avg: avg(now), prevAvg: avg(carries(prev, club, dUnit)) }]
  })

  const rounds = cur.flatMap((e) =>
    e.sport === 'golf' && e.golf.mode === 'round' ? [{ date: e.date, score: e.golf.score, holes: e.golf.holes, course: e.golf.course }] : []
  )

  const climbs = cur.filter((e) => e.sport === 'climb')
  let climb: MonthReview['climb'] = null
  if (climbs.length > 0) {
    const levels = new Map<string, LevelLine>()
    let sends = 0
    let problems = 0
    for (const e of climbs) {
      if (e.sport !== 'climb') continue
      const gymDef = findGym(settings, e.climb.gym)
      for (const p of e.climb.problems) {
        problems++
        if (p.sent === true) sends++
        const level = problemLevel(p, gymDef)
        if (!level) continue
        const line = levels.get(level.label) ?? { label: level.label, value: level.value, sent: 0, total: 0 }
        line.total++
        if (p.sent === true) line.sent++
        levels.set(level.label, line)
      }
    }
    climb = {
      sends,
      problems,
      best: bestLevel(sentLevels(cur, settings)),
      prevBest: bestLevel(sentLevels(prev, settings)),
      levels: [...levels.values()].sort((a, b) => b.value - a.value),
    }
  }

  return {
    month,
    days: distinctDays(cur),
    prevDays: distinctDays(prev),
    entries: cur.length,
    sportDays,
    minutes: cur.reduce((n, e) => n + (e.minutes ?? 0), 0),
    balls,
    dayMap,
    gym,
    golf,
    rounds,
    climb,
  }
}
