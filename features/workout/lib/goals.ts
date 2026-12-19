import { gradeValue } from './constants'
import { bestLevel, findGym, problemLevel } from './climb'
import { addDays, weekStart } from './dates'
import type { Entry, Goal, Settings } from './schema'
import { convertDistance, convertWeight, round } from './units'

// How far along each goal is, worked out in code from the saved entries.

export interface GoalProgress {
  goal: Goal
  title: string // what the goal is, e.g. 卧推 185 lb × 5
  detail: string // where it stands, e.g. 目前最好 175 lb × 5
  pct: number // 0..1, for the bar
  done: boolean
}

export const CARRY_DAYS = 30
const CARRY_MIN_SHOTS = 5

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

function clamp(v: number): number {
  return Math.max(0, Math.min(1, v))
}

// Distinct days with anything logged, per Monday.
function daysPerWeek(entries: Entry[]): Map<string, number> {
  const days = new Map<string, Set<string>>()
  for (const e of entries) {
    const w = weekStart(e.date)
    const set = days.get(w) ?? new Set<string>()
    set.add(e.date)
    days.set(w, set)
  }
  return new Map([...days.entries()].map(([w, set]) => [w, set.size]))
}

export function goalProgress(goal: Goal, entries: Entry[], settings: Settings, today: string): GoalProgress {
  const upTo = entries.filter((e) => e.date <= today)
  if (goal.kind === 'gym') {
    let best: number | null = null
    for (const e of upTo) {
      if (e.sport !== 'gym' || e.gym.session || !sameName(e.gym.exercise, goal.exercise)) continue
      for (const set of e.gym.sets) {
        if (set.weight === null || set.weight <= 0 || set.reps === null || set.reps < goal.reps) continue
        best = Math.max(best ?? 0, convertWeight(set.weight, e.gym.weightUnit, goal.unit))
      }
    }
    const done = best !== null && best >= goal.weight - 0.01
    return {
      goal,
      title: `${goal.exercise} ${goal.weight} ${goal.unit} × ${goal.reps}`,
      detail: best === null ? `还没有做到 ${goal.reps} 个的记录` : `目前做到 ${goal.reps} 个的最大重量：${round(best)} ${goal.unit}`,
      pct: best === null ? 0 : clamp(best / goal.weight),
      done,
    }
  }

  if (goal.kind === 'carry') {
    const from = addDays(today, -(CARRY_DAYS - 1))
    const carries: number[] = []
    for (const e of upTo) {
      if (e.date < from || e.sport !== 'golf' || e.golf.mode !== 'range' || e.golf.club !== goal.club) continue
      for (const shot of e.golf.shots) {
        if (shot.carry !== null && shot.carry > 0) carries.push(convertDistance(shot.carry, e.golf.distanceUnit, goal.unit))
      }
    }
    const avg = carries.length ? carries.reduce((a, b) => a + b, 0) / carries.length : null
    const enough = carries.length >= CARRY_MIN_SHOTS
    return {
      goal,
      title: `${goal.club} 平均 carry ${goal.distance} ${goal.unit}`,
      detail:
        avg === null
          ? `最近 ${CARRY_DAYS} 天没有这支杆的数据`
          : `最近 ${CARRY_DAYS} 天 ${carries.length} 球，平均 ${round(avg, 0)} ${goal.unit}${enough ? '' : `（至少 ${CARRY_MIN_SHOTS} 球才算）`}`,
      pct: avg === null ? 0 : clamp(avg / goal.distance),
      done: avg !== null && enough && avg >= goal.distance - 0.5,
    }
  }

  if (goal.kind === 'climb') {
    const target = gradeValue(goal.grade)
    const best = bestLevel(
      upTo.flatMap((e) => (e.sport === 'climb' ? e.climb.problems.filter((p) => p.sent === true).map((p) => problemLevel(p, findGym(settings, e.climb.gym))) : []))
    )
    return {
      goal,
      title: `抱石完成 ${goal.grade}`,
      detail: best === null ? '还没有完成的记录' : `目前最高完成：${best.label}`,
      // VB is -1, so shift by 2 to keep the bar sensible at the bottom grades
      pct: best === null ? 0 : clamp((best.value + 2) / (target + 2)),
      done: best !== null && best.value >= target,
    }
  }

  // days per week
  const perWeek = daysPerWeek(upTo)
  const thisWeek = weekStart(today)
  const now = perWeek.get(thisWeek) ?? 0
  let streak = 0
  let w = now >= goal.days ? thisWeek : addDays(thisWeek, -7)
  while (streak < 520 && (perWeek.get(w) ?? 0) >= goal.days) {
    streak++
    w = addDays(w, -7)
  }
  return {
    goal,
    title: `每周练 ${goal.days} 天`,
    detail: `本周 ${now}/${goal.days} 天${streak > 0 ? `，连续 ${streak} 周达到` : ''}`,
    pct: clamp(now / goal.days),
    done: now >= goal.days,
  }
}

// Goals reached that were not reached before: a one-time goal the first time,
// the weekly days goal once each week. Marks them with the day.
export function markReached(progress: GoalProgress[], today: string): { goals: Goal[]; hits: GoalProgress[] } {
  const hits: GoalProgress[] = []
  const goals = progress.map((p) => {
    const g = p.goal
    if (!p.done) return g
    const fresh = g.kind === 'days' ? !g.achievedAt || weekStart(g.achievedAt) !== weekStart(today) : !g.achievedAt
    if (!fresh) return g
    const marked = { ...g, achievedAt: today }
    hits.push({ ...p, goal: marked })
    return marked
  })
  return { goals, hits }
}
