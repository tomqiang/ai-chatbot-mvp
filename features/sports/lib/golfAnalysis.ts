import type { Round } from '@/features/golf/lib/schema'
import type { Entry, DistanceUnit } from '@/features/workout/lib/schema'
import { convertDistance, round } from '@/features/workout/lib/units'
import * as F from '@/public/golf/format.mjs'
import * as R from '@/public/golf/review.mjs'
import { daysBetween } from './dates'

// 高尔夫：最近的成绩、最值得练的一项、每支杆的落点。逐洞的算法在 public/golf/review.mjs，球场日记离线时也用它。

export type FocusId = keyof typeof R.FOCUS
export interface Opportunity {
  id: FocusId
  title: string
  fact: string
  save: number
  how: string
  rounds: number
}

export interface GolfFacts {
  form: { holes: number; average: number; of: number; was: number | null; wasOf: number; diff: number | null; scores: { date: string; score: number }[] } | null
  last: { id: string; date: string; name: string; score: number | null } | null
  cards: number // 最近有逐洞记分的几场
  chances: Opportunity[]
  best: number | null
  target: number | null
}

/** chances 看最近 60 天里有记分卡的、最多 5 场。 */
export function golfFacts(rounds: Round[], today: string, target: number | null = null): GolfFacts {
  const list = [...rounds].filter((r) => r.date <= today).sort(F.byDate)
  const cards = list.filter((r) => R.hasCard(r) && daysBetween(r.date, today) <= 60).slice(0, 5)
  return {
    form: R.form(list) as GolfFacts['form'],
    last: list[0] ? { id: list[0].id, date: list[0].date, name: list[0].name, score: list[0].score } : null,
    cards: cards.length,
    chances: R.opportunities(cards) as Opportunity[],
    best: F.scoresOf(list, 18).best,
    target,
  }
}

export interface ClubFacts {
  club: string
  unit: DistanceUnit
  shots: number // 有落点距离的
  carry: number | null // 中位数
  spread: number | null // 一半的球落在多宽的距离里
  sided: number // 有左右偏差的
  bias: number | null // 左右偏差的中位数，左负右正
  right: number // 明显偏右的
  left: number
  wide: number // 多少算明显
  days: string[]
}

const quantile = (sorted: number[], q: number) => {
  const at = (sorted.length - 1) * q
  const lo = Math.floor(at)
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (at - lo)
}
export const median = (list: number[]) => (list.length ? quantile([...list].sort((a, b) => a - b), 0.5) : null)

const WOODS = ['1号木', '3号木', '5号木', '混合杆']
/** 偏出多少算明显：木杆 15 码，铁杆 10 码。 */
export const wideFor = (club: string, unit: DistanceUnit) => Math.round(convertDistance(WOODS.includes(club) ? 15 : 10, 'yd', unit))

/** 一支杆最近的若干球。只用逐球记下来的数，没有的不猜。 */
export function clubFacts(entries: Entry[], club: string, unit: DistanceUnit, limit = 20): ClubFacts | null {
  const all: { date: string; carry: number | null; offline: number | null }[] = []
  for (const e of [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))) {
    if (e.sport !== 'golf' || e.golf.mode !== 'range' || e.golf.club !== club) continue
    const from = e.golf.distanceUnit
    for (const s of e.golf.shots) all.push({ date: e.date, carry: s.carry ? convertDistance(s.carry, from, unit) : null, offline: s.offline === null ? null : convertDistance(s.offline, from, unit) })
  }
  const shots = all.slice(0, limit)
  if (!shots.length) return null
  const carries = shots.flatMap((s) => (s.carry === null ? [] : [s.carry])).sort((a, b) => a - b)
  const sides = shots.flatMap((s) => (s.offline === null ? [] : [s.offline]))
  const wide = wideFor(club, unit)
  const mid = median(sides)
  return {
    club,
    unit,
    shots: carries.length,
    carry: carries.length ? round(quantile(carries, 0.5), 0) : null,
    spread: carries.length >= 5 ? round(quantile(carries, 0.75) - quantile(carries, 0.25), 0) : null,
    sided: sides.length,
    bias: mid === null ? null : round(mid, 0),
    right: sides.filter((s) => s >= wide).length,
    left: sides.filter((s) => s <= -wide).length,
    wide,
    days: [...new Set(shots.map((s) => s.date))],
  }
}

/** 打得最多的几支杆。 */
export function clubsUsed(entries: Entry[]): string[] {
  const n = new Map<string, number>()
  for (const e of entries) if (e.sport === 'golf' && e.golf.mode === 'range') n.set(e.golf.club, (n.get(e.golf.club) ?? 0) + e.golf.shots.length)
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([club]) => club)
}

/** 「最近 20 次 1号木里有 12 次偏右超过 15 yd」。偏向不明显就不说。 */
export function sideNote(c: ClubFacts | null): string | null {
  if (!c || c.sided < 8) return null
  const [n, way] = c.right >= c.left ? [c.right, '右'] : [c.left, '左']
  return n / c.sided >= 0.4 ? `最近 ${c.sided} 次${c.club}里有 ${n} 次偏${way}超过 ${c.wide} ${c.unit}。` : null
}
