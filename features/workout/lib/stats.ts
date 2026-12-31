import { CLUBS, type Angle } from './constants'
import { bestLevel, findGym, problemLevel, type Level } from './climb'
import type { Level as SkiLevel } from '@/features/ski/lib/words'
import { weekStart } from './dates'
import { areaName, LEVEL_IDS, skiOfDay } from './ski'
import type { Entry, Settings } from './schema'
import { convertDistance, convertWeight, round, smallToDistance } from './units'

// Progress numbers, worked out in code from saved entries (no AI, so the
// same data always gives the same chart).

export interface Point {
  x: string // day or week start, YYYY-MM-DD
  y: number
}

export interface GymSession {
  date: string
  maxWeight: number | null
  e1rm: number | null
  volume: number
  sets: { reps: number | null; weight: number | null }[]
}

export interface GymStats {
  sport: 'gym'
  items: string[]
  item: string | null
  unit: string
  sessions: GymSession[]
  maxWeight: Point[]
  e1rm: Point[]
  weeklyVolume: Point[]
  tiles: { maxWeight: number | null; e1rm: number | null; weekVolume: number }
}

export interface GolfSession {
  date: string
  shots: number
  avgCarry: number | null
  maxCarry: number | null
  spread: number | null
}

export interface GolfStats {
  sport: 'golf'
  items: string[]
  item: string | null
  unit: string
  sessions: GolfSession[]
  avgCarry: Point[]
  // one point per shot of the chosen club; offline is null when the shot has
  // no left/right number
  scatter: { offline: number | null; carry: number; date: string }[]
  // every club's shots in the period, for the landing chart (longest club first)
  dispersion: DispersionClub[]
  // left/right comes from offline when it was recorded, else from curve
  // (Toptracer screens such as Topgolf show only curve)
  sideFrom: 'offline' | 'curve'
  // the bag's distance chart, longest club first: middle half of the shots
  // (low to high) and the gap to the next shorter club
  clubs: { club: string; avgCarry: number; low: number; high: number; shots: number; gap: number | null }[]
  rounds: { date: string; score: number; holes: number | null; course: string | null }[]
  tiles: { avgCarry: number | null; maxCarry: number | null; spread: number | null; lastChange: number | null }
}

export interface DispersionShot {
  side: number | null // left (-) / right (+)
  carry: number
  total: number | null
  date: string
}
export interface DispersionClub {
  club: string
  sideFrom: 'offline' | 'curve'
  shots: DispersionShot[]
}

export interface GradeRow {
  grade: string
  tried: number
  sent: number
  attempts: number
  angles: Partial<Record<Angle | 'none', { tried: number; sent: number }>>
}

export interface ClimbStats {
  sport: 'climb'
  grades: GradeRow[] // hardest first
  weeklyTop: Point[]
  sessions: { date: string; problems: number; sends: number; topSent: string | null }[]
  tiles: { topSent: string | null; weekSends: number; avgAttempts: number | null }
}

export interface SkiDayLine {
  date: string
  runs: number | null
  minutes: number | null
  vertical: number | null
  levels: Partial<Record<SkiLevel, number>>
  area: string
}
export interface SkiStats {
  sport: 'ski'
  days: SkiDayLine[] // oldest first
  // 这段时间加起来；null = 一天都没记过这一样
  total: { days: number; runs: number | null; minutes: number | null; vertical: number | null; levels: Partial<Record<SkiLevel, number>> }
  week: { days: number; runs: number | null }
}

export type Stats = GymStats | GolfStats | ClimbStats | SkiStats

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

function stdDev(values: number[]): number | null {
  if (values.length < 2) return null
  const m = mean(values)!
  return Math.sqrt(values.reduce((a, v) => a + (v - m) ** 2, 0) / (values.length - 1))
}

// Epley estimate; only trusted up to 12 reps.
export function estimate1rm(weight: number, reps: number): number | null {
  if (weight <= 0 || reps < 1 || reps > 12) return null
  return reps === 1 ? weight : weight * (1 + reps / 30)
}

function mostCommon(names: string[]): string[] {
  const count = new Map<string, number>()
  for (const name of names) count.set(name, (count.get(name) ?? 0) + 1)
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name)
}

export function gymStats(entries: Entry[], settings: Settings, item: string | null, today: string): GymStats {
  // Sessions with no sets ("练了一小时腿") have nothing to chart.
  const gym = entries.flatMap((e) => (e.sport === 'gym' && !e.gym.session ? [{ date: e.date, ...e.gym }] : []))
  const items = mostCommon(gym.map((g) => g.exercise))
  const chosen = item && items.includes(item) ? item : items[0] ?? null
  const unit = settings.weightUnit
  const byDay = new Map<string, GymSession>()
  for (const g of gym.filter((g) => g.exercise === chosen)) {
    const s = byDay.get(g.date) ?? { date: g.date, maxWeight: null, e1rm: null, volume: 0, sets: [] }
    for (const set of g.sets) {
      const w = set.weight === null ? null : round(convertWeight(set.weight, g.weightUnit, unit))
      s.sets.push({ reps: set.reps, weight: w })
      if (w !== null) s.maxWeight = Math.max(s.maxWeight ?? 0, w)
      if (w !== null && set.reps !== null) {
        s.volume += w * set.reps
        const est = estimate1rm(w, set.reps)
        if (est !== null) s.e1rm = Math.max(s.e1rm ?? 0, round(est))
      }
    }
    byDay.set(g.date, s)
  }
  const sessions = [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date))
  const weeks = new Map<string, number>()
  for (const s of sessions) weeks.set(weekStart(s.date), (weeks.get(weekStart(s.date)) ?? 0) + s.volume)
  const thisWeek = weekStart(today)
  return {
    sport: 'gym',
    items,
    item: chosen,
    unit,
    sessions,
    maxWeight: sessions.filter((s) => s.maxWeight !== null).map((s) => ({ x: s.date, y: s.maxWeight! })),
    e1rm: sessions.filter((s) => s.e1rm !== null).map((s) => ({ x: s.date, y: s.e1rm! })),
    weeklyVolume: [...weeks.entries()].map(([x, y]) => ({ x, y: Math.round(y) })),
    tiles: {
      maxWeight: sessions.reduce<number | null>((m, s) => (s.maxWeight === null ? m : Math.max(m ?? 0, s.maxWeight)), null),
      e1rm: sessions.reduce<number | null>((m, s) => (s.e1rm === null ? m : Math.max(m ?? 0, s.e1rm)), null),
      weekVolume: Math.round(weeks.get(thisWeek) ?? 0),
    },
  }
}

export function golfStats(entries: Entry[], settings: Settings, item: string | null): GolfStats {
  const unit = settings.distanceUnit
  const ranges = entries.flatMap((e) => (e.sport === 'golf' && e.golf.mode === 'range' ? [{ date: e.date, ...e.golf }] : []))
  const rounds = entries.flatMap((e) =>
    e.sport === 'golf' && e.golf.mode === 'round' && e.golf.score !== null
      ? [{ date: e.date, score: e.golf.score, holes: e.golf.holes, course: e.golf.course }]
      : []
  )
  const items = mostCommon(ranges.map((r) => r.club))
  const chosen = item && items.includes(item) ? item : items.includes('7号铁') ? '7号铁' : items[0] ?? null

  const carryOf = (r: (typeof ranges)[number]) =>
    r.shots.filter((s) => s.carry !== null).map((s) => convertDistance(s.carry!, r.distanceUnit, unit))

  const clubs = new Map<string, number[]>()
  for (const r of ranges) clubs.set(r.club, [...(clubs.get(r.club) ?? []), ...carryOf(r)])

  const dispersion: DispersionClub[] = [...new Set(ranges.map((r) => r.club))]
    .filter((club) => club !== '推杆')
    .sort((a, b) => CLUBS.indexOf(a as (typeof CLUBS)[number]) - CLUBS.indexOf(b as (typeof CLUBS)[number]))
    .map((club) => {
      const rs = ranges.filter((r) => r.club === club)
      const from: 'offline' | 'curve' = rs.some((r) => r.shots.some((x) => x.offline !== null)) ? 'offline' : 'curve'
      const shots: DispersionShot[] = rs
        .flatMap((r) =>
          r.shots
            .filter((x) => x.carry !== null)
            .map((x) => {
              const side =
                from === 'offline'
                  ? x.offline === null ? null : convertDistance(x.offline, r.distanceUnit, unit)
                  : typeof x.curve === 'number' ? smallToDistance(x.curve, r.distanceUnit, unit) : null
              return {
                side: side === null ? null : round(side),
                carry: round(convertDistance(x.carry!, r.distanceUnit, unit)),
                total: x.total === null ? null : round(convertDistance(x.total, r.distanceUnit, unit)),
                date: r.date,
              }
            })
        )
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-200)
      return { club, sideFrom: from, shots }
    })
    .filter((c) => c.shots.length > 0)

  const byDay = new Map<string, { carries: number[]; offlines: number[] }>()
  const scatter: GolfStats['scatter'] = []
  const mine = ranges.filter((r) => r.club === chosen)
  const sideFrom: 'offline' | 'curve' = mine.some((r) => r.shots.some((x) => x.offline !== null)) ? 'offline' : 'curve'
  const sideOf = (shot: (typeof mine)[number]['shots'][number], r: (typeof mine)[number]): number | null => {
    if (sideFrom === 'offline') return shot.offline === null ? null : convertDistance(shot.offline, r.distanceUnit, unit)
    return typeof shot.curve === 'number' ? smallToDistance(shot.curve, r.distanceUnit, unit) : null
  }
  for (const r of mine) {
    const day = byDay.get(r.date) ?? { carries: [], offlines: [] }
    for (const shot of r.shots) {
      if (shot.carry === null) continue
      const carry = convertDistance(shot.carry, r.distanceUnit, unit)
      day.carries.push(carry)
      const off = sideOf(shot, r)
      if (off !== null) day.offlines.push(off)
      scatter.push({ offline: off === null ? null : round(off), carry: round(carry), date: r.date })
    }
    byDay.set(r.date, day)
  }
  const sessions: GolfSession[] = [...byDay.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .filter(([, d]) => d.carries.length > 0)
    .map(([date, d]) => ({
      date,
      shots: d.carries.length,
      avgCarry: round(mean(d.carries)!),
      maxCarry: round(Math.max(...d.carries)),
      spread: (() => {
        const sd = stdDev(d.offlines.length >= 2 ? d.offlines : [])
        return sd === null ? null : round(sd)
      })(),
    }))
  const allCarries = [...byDay.values()].flatMap((d) => d.carries)
  const allOff = [...byDay.values()].flatMap((d) => d.offlines)
  const last = sessions.at(-1)
  const prev = sessions.at(-2)
  return {
    sport: 'golf',
    items,
    item: chosen,
    unit,
    sessions,
    avgCarry: sessions.map((s) => ({ x: s.date, y: s.avgCarry! })),
    scatter: scatter.sort((a, b) => a.date.localeCompare(b.date)).slice(-150),
    dispersion,
    sideFrom,
    clubs: [...clubs.entries()]
      .filter(([club, c]) => c.length > 0 && club !== '推杆')
      .sort((a, b) => CLUBS.indexOf(a[0] as (typeof CLUBS)[number]) - CLUBS.indexOf(b[0] as (typeof CLUBS)[number]))
      .map(([club, c]) => {
        const sorted = [...c].sort((a, b) => a - b)
        return {
          club,
          avgCarry: round(mean(c)!, 0),
          low: round(quantile(sorted, 0.25), 0),
          high: round(quantile(sorted, 0.75), 0),
          shots: c.length,
          gap: null as number | null,
        }
      })
      .map((row, i, rows) => ({ ...row, gap: i + 1 < rows.length ? row.avgCarry - rows[i + 1].avgCarry : null })),
    rounds,
    tiles: {
      avgCarry: allCarries.length ? round(mean(allCarries)!) : null,
      maxCarry: allCarries.length ? round(Math.max(...allCarries)) : null,
      spread: (() => {
        const sd = stdDev(allOff.length >= 2 ? allOff : [])
        return sd === null ? null : round(sd)
      })(),
      lastChange: last?.avgCarry != null && prev?.avgCarry != null ? round(last.avgCarry - prev.avgCarry) : null,
    },
  }
}

export function climbStats(entries: Entry[], settings: Settings, today: string): ClimbStats {
  // Every problem with its level: a V grade, or the colour circuit of its gym.
  const climbs = entries.flatMap((e) => {
    if (e.sport !== 'climb' || e.climb.problems.length === 0) return []
    const gym = findGym(settings, e.climb.gym)
    return [{ date: e.date, problems: e.climb.problems.map((p) => ({ ...p, level: problemLevel(p, gym) })) }]
  })
  const weeks = new Map<string, Level[]>()
  const byDay = new Map<string, { problems: number; sends: Level[]; sendCount: number }>()
  const attempts: number[] = []
  for (const c of climbs) {
    const sent = c.problems.flatMap((p) => (p.sent === true && p.level ? [p.level] : []))
    const w = weekStart(c.date)
    weeks.set(w, [...(weeks.get(w) ?? []), ...sent])
    const d = byDay.get(c.date) ?? { problems: 0, sends: [], sendCount: 0 }
    d.problems += c.problems.length
    d.sends.push(...sent)
    // 完成数算所有完成的线，没记等级/颜色的也算（和回顾页口径一致）。
    d.sendCount += c.problems.filter((p) => p.sent === true).length
    byDay.set(c.date, d)
    for (const p of c.problems) if (p.attempts !== null) attempts.push(p.attempts)
  }
  const weeklyTop = [...weeks.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .flatMap(([x, g]) => {
      const top = bestLevel(g)
      return top === null ? [] : [{ x, y: top.value }]
    })
  const avg = mean(attempts)
  const grades = new Map<string, GradeRow & { value: number }>()
  for (const c of climbs) {
    for (const p of c.problems) {
      if (p.level === null) continue
      const row = grades.get(p.level.label) ?? { grade: p.level.label, value: p.level.value, tried: 0, sent: 0, attempts: 0, angles: {} }
      const key: Angle | 'none' = p.angle ?? 'none'
      const cell = row.angles[key] ?? { tried: 0, sent: 0 }
      row.tried += 1
      cell.tried += 1
      if (p.sent === true) {
        row.sent += 1
        cell.sent += 1
      }
      row.attempts += p.attempts ?? 0
      row.angles[key] = cell
      grades.set(p.level.label, row)
    }
  }
  return {
    sport: 'climb',
    grades: [...grades.values()].sort((a, b) => b.value - a.value || a.grade.localeCompare(b.grade)).map(({ value: _v, ...row }) => row),
    weeklyTop,
    sessions: [...byDay.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, d]) => ({ date, problems: d.problems, sends: d.sendCount, topSent: bestLevel(d.sends)?.label ?? null })),
    tiles: {
      topSent: bestLevel(climbs.flatMap((c) => c.problems.flatMap((p) => (p.sent === true && p.level ? [p.level] : []))))?.label ?? null,
      weekSends: [...byDay.entries()].filter(([date]) => weekStart(date) === weekStart(today)).reduce((n, [, d]) => n + d.sendCount, 0),
      avgAttempts: avg === null ? null : round(avg),
    },
  }
}

// 一天算一次：滑雪日记那份已经是全天的，同一天另外手打的不再加。
export function skiStats(entries: Entry[], today: string): SkiStats {
  const byDate = new Map<string, Entry[]>()
  for (const e of entries) if (e.sport === 'ski') byDate.set(e.date, [...(byDate.get(e.date) ?? []), e])
  const days = [...byDate]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .flatMap(([date, list]): SkiDayLine[] => {
      const e = skiOfDay(list)
      return e ? [{ date, runs: e.ski.runs, minutes: e.minutes || null, vertical: e.ski.vertical, levels: e.ski.levels, area: areaName(e.ski.area) }] : []
    })
  const add = (values: (number | null)[]) => {
    const said = values.filter((v): v is number => v !== null)
    return said.length ? said.reduce((a, b) => a + b, 0) : null
  }
  const levels: SkiStats['total']['levels'] = {}
  for (const d of days) for (const l of LEVEL_IDS) if (d.levels[l]) levels[l] = (levels[l] ?? 0) + d.levels[l]!
  const week = days.filter((d) => weekStart(d.date) === weekStart(today))
  return {
    sport: 'ski',
    days,
    total: { days: days.length, runs: add(days.map((d) => d.runs)), minutes: add(days.map((d) => d.minutes)), vertical: add(days.map((d) => d.vertical)), levels },
    week: { days: week.length, runs: add(week.map((d) => d.runs)) },
  }
}
