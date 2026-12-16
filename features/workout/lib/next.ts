import { daysBetween } from './dates'
import type { Entry, WeightUnit } from './schema'
import { convertWeight, round } from './units'

// What to do next time on one exercise, worked out in code from the last
// sessions (no AI):
//   every set at the top weight reached the reps of the first one -> add a step
//   missed reps once -> stay at that weight
//   missed reps twice in a row at the same weight -> drop about 10%
//   a long break -> start again a little lighter
//   no weight (bodyweight) -> one more rep per set

export interface PastSession {
  date: string
  sets: { weight: number | null; reps: number | null }[] // in the chosen unit
}

export type NextKind = 'add' | 'hold' | 'deload' | 'reps' | 'restart'

export interface NextSuggestion {
  kind: NextKind
  weight: number | null
  reps: number | null
  sets: number
  text: string // one line, in Chinese
}

export interface NextPlan {
  exercise: string
  unit: WeightUnit
  last: PastSession | null
  suggestion: NextSuggestion | null
}

const STEP: Record<WeightUnit, number> = { lb: 5, kg: 2.5 }
const LONG_BREAK_DAYS = 21

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

// One session per day for this exercise, oldest first.
export function pastSessions(entries: Entry[], exercise: string, unit: WeightUnit): PastSession[] {
  const byDay = new Map<string, PastSession>()
  for (const e of entries) {
    if (e.sport !== 'gym' || e.gym.session || !sameName(e.gym.exercise, exercise)) continue
    const s = byDay.get(e.date) ?? { date: e.date, sets: [] }
    for (const set of e.gym.sets) {
      s.sets.push({ reps: set.reps, weight: set.weight === null ? null : round(convertWeight(set.weight, e.gym.weightUnit, unit)) })
    }
    byDay.set(e.date, s)
  }
  return [...byDay.values()].filter((s) => s.sets.length > 0).sort((a, b) => a.date.localeCompare(b.date))
}

interface Judged {
  top: number | null // heaviest weight, null when no weight was given
  working: number // sets at the top weight
  target: number | null // reps of the first set at the top weight
  hit: boolean
}

function judge(s: PastSession): Judged {
  const weights = s.sets.map((x) => x.weight).filter((w): w is number => w !== null && w > 0)
  const top = weights.length ? Math.max(...weights) : null
  const working = top === null ? s.sets : s.sets.filter((x) => x.weight !== null && Math.abs(x.weight - top) < 0.01)
  const target = working.find((x) => x.reps !== null)?.reps ?? null
  const hit = target !== null && working.every((x) => x.reps !== null && x.reps >= target)
  return { top, working: working.length, target, hit }
}

function roundTo(value: number, step: number): number {
  return Math.max(step, Math.round(value / step) * step)
}

function setsText(n: number, reps: number | null): string {
  return reps === null ? `${n} 组` : `${n} 组 × ${reps}`
}

export function suggestNext(sessions: PastSession[], unit: WeightUnit, today: string): NextSuggestion | null {
  const last = sessions[sessions.length - 1]
  if (!last) return null
  const j = judge(last)
  const step = STEP[unit]
  const gap = daysBetween(last.date, today)

  if (j.top === null) {
    if (j.target === null) return null
    return {
      kind: 'reps',
      weight: null,
      reps: j.target + 1,
      sets: j.working,
      text: `上次自重 ${setsText(j.working, j.target)}，这次每组多做 1 个，做 ${j.target + 1} 个。`,
    }
  }

  if (gap > LONG_BREAK_DAYS) {
    const w = roundTo(j.top * 0.9, step)
    return {
      kind: 'restart',
      weight: w,
      reps: j.target,
      sets: j.working,
      text: `隔了 ${gap} 天，先用上次 ${j.top} ${unit} 的九成左右，${w} ${unit} ${setsText(j.working, j.target)}，找回感觉再加。`,
    }
  }

  if (j.hit) {
    const w = round(j.top + step)
    return {
      kind: 'add',
      weight: w,
      reps: j.target,
      sets: j.working,
      text: `上次 ${j.top} ${unit} 每组都做满了 ${j.target} 个，这次加到 ${w} ${unit}，${setsText(j.working, j.target)}。`,
    }
  }

  const prev = sessions[sessions.length - 2]
  const pj = prev ? judge(prev) : null
  if (pj && pj.top !== null && Math.abs(pj.top - j.top) < 0.01 && !pj.hit) {
    const w = roundTo(j.top * 0.9, step)
    return {
      kind: 'deload',
      weight: w,
      reps: j.target,
      sets: j.working,
      text: `连着两次 ${j.top} ${unit} 都没做满，先降到 ${w} ${unit} 把 ${setsText(j.working, j.target)} 做满，再往回加。`,
    }
  }

  return {
    kind: 'hold',
    weight: j.top,
    reps: j.target,
    sets: j.working,
    text: `上次 ${j.top} ${unit} 后面几组没做满，这次还用 ${j.top} ${unit}，争取每组都做到 ${j.target} 个。`,
  }
}

export function nextPlan(entries: Entry[], exercise: string, unit: WeightUnit, today: string): NextPlan {
  const sessions = pastSessions(entries.filter((e) => e.date <= today), exercise, unit)
  return { exercise, unit, last: sessions[sessions.length - 1] ?? null, suggestion: suggestNext(sessions, unit, today) }
}
