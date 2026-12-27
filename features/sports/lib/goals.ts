import { SEASON_END, SEASON_START } from '@/features/ski/lib/pass'
import { SKILL_STATES, skillName, STATE_NAME } from '@/features/ski/lib/skills'
import { convertDistance } from '@/features/workout/lib/units'
import * as F from '@/public/golf/format.mjs'
import { daysBetween, weekStart } from './dates'
import type { Everything } from './load'
import { METRICS, type Metric } from './metrics'
import type { Goal, GoalInput } from './schema'

// 目标走到哪了，全从记录里数，不能自己填进度。只有「自己定的」那种由用户自己打勾。

export interface Reading {
  value: number | null // null = 数据还不够
  note: string // 按什么算的
}
export interface GoalView extends Goal {
  title: string
  now: Reading
  pct: number | null
  done: boolean
  left: string // 还有几天
}

type World = Pick<Everything, 'today' | 'rounds' | 'activities' | 'ski' | 'entries' | 'settings'>
const none = (note: string): Reading => ({ value: null, note })
const r1 = (n: number) => Math.round(n * 10) / 10

/** 现在是多少。since 是定目标那天，只有「打过几个球场」「滑过几个区」这类从那天或者雪季开头数起。 */
export function measure(metric: Metric, w: World, more: { skill?: string | null; since?: string } = {}): Reading {
  const rounds = [...w.rounds].filter((r) => r.date <= w.today).sort(F.byDate)
  const cards = rounds.filter((r) => r.card.some((h) => h.score)).slice(0, 5)
  const holes = cards.flatMap((r) => r.card.filter((h) => h.score))
  const season = w.ski.days.filter((d) => d.date >= SEASON_START && d.date <= SEASON_END)
  const month = w.today.slice(0, 7)
  switch (metric) {
    case 'golf-score': {
      const best = F.scoresOf(rounds, 18).best
      return best ? { value: best, note: '18 洞最好成绩' } : none('还没有打完 18 洞的成绩')
    }
    case 'golf-average': {
      const list = F.scoresOf(rounds, 18).list.slice(0, 5) as { score: number }[]
      return list.length >= 3 ? { value: r1(list.reduce((n, r) => n + r.score, 0) / list.length), note: `最近 ${list.length} 场 18 洞平均` } : none('打满 3 场 18 洞才算')
    }
    case 'golf-three-putt': {
      const putted = holes.filter((h) => h.putts !== null && h.putts !== undefined)
      return putted.length >= 9 ? { value: r1((putted.filter((h) => h.putts! >= 3).length / putted.length) * 18), note: `最近 ${cards.length} 场，记了推杆的 ${putted.length} 洞` } : none('记满 9 个洞的推杆才算')
    }
    case 'golf-fairway': {
      const list = holes.filter((h) => h.par > 3 && h.fairway !== null)
      return list.length >= 7 ? { value: Math.round((list.filter((h) => h.fairway).length / list.length) * 100), note: `最近 ${cards.length} 场，${list.length} 次开球` } : none('记满 7 次开球才算')
    }
    case 'golf-green': {
      const list = holes.map((h) => F.onGreen(h) as boolean | null).filter((x) => x !== null)
      return list.length >= 9 ? { value: Math.round((list.filter(Boolean).length / list.length) * 100), note: `最近 ${cards.length} 场，${list.length} 洞` } : none('记满 9 个洞的推杆才算')
    }
    case 'golf-drive': {
      const side = w.entries.flatMap((e) => (e.sport === 'golf' && e.golf.mode === 'range' && e.golf.club === '1号木' ? e.golf.shots.flatMap((s) => (s.offline === null ? [] : [{ date: e.date, off: Math.abs(convertDistance(s.offline, (e.golf as { distanceUnit: 'yd' | 'm' }).distanceUnit, 'yd')) }])) : [])).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20)
      return side.length >= 10 ? { value: Math.round((side.filter((x) => x.off < 15).length / side.length) * 100), note: `最近 ${side.length} 次 1号木，偏不到 15 码的` } : none('记满 10 次 1号木的左右偏差才算')
    }
    case 'golf-courses':
      return { value: new Set(rounds.filter((r) => r.course).map((r) => r.course)).size, note: '写过日记的球场' }
    case 'ski-days':
      return { value: season.length, note: '这个雪季' }
    case 'ski-hours': {
      const timed = season.filter((d) => d.minutes)
      return { value: r1(timed.reduce((n, d) => n + d.minutes!, 0) / 60), note: `这个雪季${timed.length < season.length ? `，${season.length - timed.length} 天没记时长` : ''}` }
    }
    case 'ski-areas':
      return { value: new Set(season.flatMap((d) => (d.area ? [d.area] : []))).size, note: '这个雪季去过的区' }
    case 'ski-skill': {
      const state = (more.skill && w.ski.skills[more.skill]?.state) || 'none'
      return { value: SKILL_STATES.indexOf(state), note: `自己评的：${STATE_NAME[state]}` }
    }
    case 'gym-week':
      return { value: w.activities.filter((a) => a.sport === 'gym' && a.date >= weekStart(w.today) && a.date <= w.today).length, note: '这周' }
    case 'days-week':
      return { value: new Set(w.activities.filter((a) => a.sport !== 'swing_analysis' && a.date >= weekStart(w.today) && a.date <= w.today).map((a) => a.date)).size, note: '这周' }
    case 'practice-month':
      return { value: w.activities.filter((a) => (a.sport === 'golf_range' || a.sport === 'golf_practice') && a.date.startsWith(month) && a.date <= w.today).length, note: '这个月' }
    case 'own':
      return none('做到了自己打勾')
  }
}

export function goalTitle(g: Pick<GoalInput, 'metric' | 'target' | 'title' | 'skill'>, skills: Everything['ski']['skills'] = {}): string {
  const m = METRICS[g.metric]
  if (g.metric === 'own') return g.title
  if (g.metric === 'ski-skill') return `${skillName(g.skill ?? '', skills)}练到「${STATE_NAME[SKILL_STATES[g.target] ?? 'steady']}」`
  return m.say(g.target)
}

export function goalView(g: Goal, w: World): GoalView {
  const m = METRICS[g.metric]
  const now = measure(g.metric, w, { skill: g.skill })
  const hit = g.metric === 'own' ? !!g.doneAt : now.value !== null && (m.down ? now.value <= g.target : now.value >= g.target)
  // 往下降的（杆数、三推）从定目标那天的数往目标走；往上数的从 0 走
  let pct: number | null = null
  if (hit) pct = 1
  else if (now.value !== null) {
    const from = m.down || m.rate ? g.baseline : 0
    pct = from === null || from === g.target ? null : Math.max(0, Math.min(1, (now.value - from) / (g.target - from)))
  }
  const days = g.deadline ? daysBetween(w.today, g.deadline) : null
  return { ...g, title: goalTitle(g, w.ski.skills), now, pct, done: hit, left: days === null ? '' : days < 0 ? `${-days} 天前到期` : days === 0 ? '今天到期' : `还有 ${days} 天` }
}

export const goalViews = (goals: Goal[], w: World): GoalView[] => goals.map((g) => goalView(g, w)).sort((a, b) => Number(b.active) - Number(a.active) || Number(a.done) - Number(b.done) || (a.deadline ?? '9').localeCompare(b.deadline ?? '9'))

/** 每周、每月从头数的那几种，进这周的安排里显示。 */
export const weekly = (list: GoalView[]) => list.filter((g) => g.active && (g.metric === 'gym-week' || g.metric === 'days-week' || g.metric === 'practice-month'))
