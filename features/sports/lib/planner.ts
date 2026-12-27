import { golfGrade } from '@/features/golf/lib/weather'
import { planDay } from '@/features/ski/lib/pass'
import { sky, wet } from '@/public/golf/format.mjs'
import { conflicts, type Activity, type LivePlan } from './activity'
import { addDays, daysBetween, weekday } from './dates'
import type { PlanKind } from './names'
import { dayOptions, type Context, type Option } from './recommendations'
import { open } from './schema'

// 接下来几天怎么排。全是规则，没有 AI。
// 只往空着的日子里填「建议」，用户点了采用才变成计划；定好的、锁住的一项都不动。

export interface PlanDay {
  date: string
  plans: LivePlan[] // 排好的、做完的、跳过的
  done: Activity[] // 没有计划也做了的
  suggestion: Option | null
  others: Option[] // 换一个
  weather: string[] // 和这天有关的天气，一行一条
  clash: { a: string; b: string }[] // 时间撞上的两项
  off: boolean // 自己说这天不练
}
export interface Adjustment {
  plan: LivePlan
  why: string // 变成什么样了
  option: Option | null // 换成什么；没有合适的就只提醒
}
export interface WeekPlan {
  from: string
  today: string
  days: PlanDay[]
  adjustments: Adjustment[]
  basis: string // 按什么排的
}

type Counted = 'gym' | 'golf_practice' | 'golf_round' | 'ski' | 'climbing'
const COUNTED: Counted[] = ['gym', 'golf_practice', 'golf_round', 'ski', 'climbing']
const SPORT: Record<Counted, string[]> = { gym: ['gym'], golf_practice: ['golf_range', 'golf_practice'], golf_round: ['golf_round'], ski: ['ski'], climbing: ['climbing'] }
const HEAVY = (k: PlanKind, holes: number | null) => k === 'ski' || (k === 'golf_round' && holes === 18)

/** 七天里每种最多排几次：自己填过次数的照填的，没填的照最近四周的习惯，看重但还没开始的给一次。 */
export function quotas(c: Context): Record<Counted, number> {
  const p = c.profile
  const since = addDays(c.today, -28)
  const recent = c.activities.filter((a) => a.date >= since && a.date < c.today)
  // 才记了一两周的，按有记录的那几周平均，不当成四周
  const first = recent.reduce((d, a) => (a.date < d ? a.date : d), c.today)
  const weeks = Math.max(1, Math.min(4, Math.ceil(daysBetween(first, c.today) / 7)))
  const habit = (k: Counted) => Math.round(recent.filter((a) => SPORT[k].includes(a.sport)).length / weeks)
  const wants = (family: 'golf' | 'ski' | 'gym' | 'climb') => p.priorities.includes(family)
  return {
    gym: p.gym.perWeek ?? Math.min(4, Math.max(habit('gym'), wants('gym') ? 2 : 1)),
    golf_practice: p.golf.practicePerWeek ?? Math.min(3, Math.max(habit('golf_practice'), wants('golf') || c.golf.last ? 1 : 0)),
    golf_round: p.golf.roundsPerWeek ?? Math.min(2, Math.max(habit('golf_round'), wants('golf') || c.golf.last ? 1 : 0)),
    ski: Math.min(2, Math.max(habit('ski'), wants('ski') || c.activities.some((a) => a.sport === 'ski') ? 1 : 0)),
    climbing: Math.min(3, Math.max(habit('climbing'), wants('climb') ? 1 : 0)),
  }
}

/** 从 from 起七天。过去的日子只看，不建议。 */
export function planWeek(c: Context, from: string): WeekPlan {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const inRange = (d: string) => d >= dates[0] && d <= dates[6]
  const left = quotas(c)
  // 这七天里已经排好和做完的，先从次数里扣掉
  for (const k of COUNTED) {
    left[k] -= c.plans.filter((p) => p.kind === k && inRange(p.date) && open(p)).length
    left[k] -= c.activities.filter((a) => SPORT[k].includes(a.sport) && inRange(a.date)).length
  }
  const busy = new Set([...c.plans.filter((p) => p.status !== 'cancelled' && p.status !== 'skipped').map((p) => p.date), ...c.activities.filter((a) => a.sport !== 'swing_analysis').map((a) => a.date)])
  const skipped = new Map<string, Set<PlanKind>>()
  for (const f of c.feedback) if (f.action === 'dismiss' && inRange(f.date)) skipped.set(f.date, new Set([...(skipped.get(f.date) ?? []), f.kind]))
  for (const p of c.plans) if (inRange(p.date) && (p.status === 'skipped' || p.status === 'cancelled')) skipped.set(p.date, new Set([...(skipped.get(p.date) ?? []), p.kind]))
  const offDay = (d: string) => c.profile.days.length > 0 && !c.profile.days.includes(weekday(d))
  const free = dates.filter((d) => d >= c.today && !busy.has(d) && !offDay(d))
  // 至少留两天歇着
  let room = Math.min(free.length, 5 - dates.filter((d) => busy.has(d)).length)

  const chosen = new Map<string, Option>()
  // 排进去的先当成计划，后面几天的建议就会躲开它（比如滑雪前一天不练腿）
  const now: Context = { ...c, plans: [...c.plans] }
  const near = (d: string, n: number): { kind: PlanKind; holes: number | null }[] => {
    const day = addDays(d, n)
    return [...now.plans.filter((p) => p.date === day && (open(p) || p.status === 'completed')), ...c.activities.filter((a) => a.date === day).map((a) => ({ kind: (a.sport === 'golf_range' ? 'golf_practice' : a.sport) as PlanKind, holes: a.sport === 'golf_round' ? 18 : null }))]
  }
  const fits = (d: string, o: Option) => {
    if (!COUNTED.includes(o.kind as Counted) || left[o.kind as Counted] <= 0 || skipped.get(d)?.has(o.kind)) return false
    const around = [...near(d, -1), ...near(d, 1)]
    if (o.kind !== 'golf_practice' && around.some((x) => x.kind === o.kind)) return false
    if (HEAVY(o.kind, o.holes) && around.some((x) => HEAVY(x.kind, x.holes))) return false
    // 连着动不超过四天
    let run = 1
    for (const step of [-1, 1]) for (let n = step; near(d, n).some((x) => x.kind !== 'rest' && x.kind !== 'recovery'); n += step) run++
    return run <= 4
  }
  while (room > 0) {
    let best: { date: string; option: Option; value: number } | null = null
    for (const date of free) {
      if (chosen.has(date)) continue
      const o = dayOptions(now, date).options.find((x) => fits(date, x))
      if (!o) continue
      // 还差得多的先排，同分的早一天
      const value = o.score + left[o.kind as Counted] * 3 - daysBetween(c.today, date) * 0.01
      if (!best || value > best.value) best = { date, option: o, value }
    }
    if (!best) break
    chosen.set(best.date, best.option)
    left[best.option.kind as Counted]--
    now.plans.push(asPlan(best.option, best.date))
    room--
  }

  const days = dates.map((date): PlanDay => {
    const plans = c.plans.filter((p) => p.date === date && p.status !== 'cancelled').sort((a, b) => (a.start ?? '99').localeCompare(b.start ?? '99'))
    const own = new Set(plans.flatMap((p) => (p.matched ? [p.matched.key] : [])))
    const suggestion = chosen.get(date) ?? null
    const others = date >= c.today ? dayOptions(now, date).options.filter((o) => o.id !== suggestion?.id && !skipped.get(date)?.has(o.kind)) : []
    const pairs = plans.filter(open).flatMap((p) => conflicts(p, plans.filter(open)).filter((q) => q.id > p.id).map((q) => ({ a: p.title, b: q.title })))
    return { date, plans, done: c.activities.filter((a) => a.date === date && !own.has(a.key) && a.sport !== 'swing_analysis'), suggestion, others, weather: dayWeather(c, date, [...plans.filter(open).map((p) => p.kind), ...(suggestion ? [suggestion.kind] : [])]), clash: pairs, off: offDay(date) }
  })
  const set = [c.profile.days.length ? '你选的训练日' : '', c.profile.priorities.length ? '你看重的先后' : '', c.profile.gym.perWeek !== null || c.profile.golf.practicePerWeek !== null || c.profile.golf.roundsPerWeek !== null ? '你填的每周次数' : '最近四周的习惯', '天气'].filter(Boolean)
  return { from, today: c.today, days, adjustments: adjustments(c).filter((a) => inRange(a.plan.date)), basis: `按${set.join('、')}排的。` }
}

function asPlan(o: Option, date: string): LivePlan {
  return { id: `draft:${date}`, date, start: o.start, minutes: o.minutes, kind: o.kind, title: o.title, focus: '', note: '', course: null, holes: o.holes, area: null, skills: [], practice: null, locked: false, status: 'planned', origin: 'coach', activity: null, unlinked: [], reason: '', kept: '', createdAt: '', updatedAt: '', rev: 1, matched: null, lost: false, auto: false }
}

function dayWeather(c: Context, date: string, kinds: PlanKind[]): string[] {
  const out: string[] = []
  const g = c.weather.golf?.find((d) => d.date === date)
  if (kinds.some((k) => k === 'golf_round' || k === 'golf_practice') && g) out.push(`${sky(g.code)[1]}，${g.lo} 到 ${g.hi} 度，${wet(g, '基本不下雨')}`)
  if (kinds.includes('ski')) {
    const s = c.weather.snow?.find((d) => d.date === date)
    if (s) out.push(`山口预报新雪 ${s.snowCm} cm`)
    const p = planDay(date)
    if (p.status === 'after3') out.push('雪票 15:00 起能用')
  }
  return out
}

/**
 * 定好的计划和现在的天气、开放时间对不上时，给一个换法。只是给，点了「接受」才换；
 * 点过「保留原计划」的，情况没变就不再问。
 */
export function adjustments(c: Context): Adjustment[] {
  return c.plans.flatMap((p): Adjustment[] => {
    if (p.status !== 'planned' || p.date < c.today || daysBetween(c.today, p.date) > 6) return []
    if (p.kind !== 'golf_round' && p.kind !== 'ski') return []
    // 算的时候先当这项不在，免得它自己挡住自己
    const rest: Context = { ...c, plans: c.plans.filter((x) => x.id !== p.id) }
    const { options, out } = dayOptions(rest, p.date)
    const id = p.kind === 'ski' ? 'ski' : `golf-${p.holes ?? 18}`
    const ruled = out.find((o) => o.id === id && !o.said)
    const day = c.weather.golf?.find((d) => d.date === p.date)
    // 没拿到天气不算变坏
    const bad = ruled && !ruled.why.includes('没拿到') && !ruled.why.startsWith('你填了') ? ruled.why : ''
    const rainy = !bad && p.kind === 'golf_round' && day && golfGrade(day) === 1 && day.rain >= 3 ? wet(day) : ''
    const why = bad || rainy
    if (!why || p.kept === why) return []
    const has = new Set(rest.plans.filter((x) => x.date === p.date && open(x)).map((x) => x.kind))
    const swap = options.filter((o) => o.kind !== 'rest' && o.id !== id && !has.has(o.kind))
    return [{ plan: p, why, option: swap[0] ?? null }]
  })
}
