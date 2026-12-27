import { stats } from '@/public/golf/review.mjs'
import type { Activity, LivePlan } from './activity'
import { addDays, daysBetween, duration, shortDay, weekdayName } from './dates'
import { golfFacts } from './golfAnalysis'
import { goalViews, type GoalView } from './goals'
import type { Everything } from './load'
import { KIND_NAME, type PlanKind, type SportType } from './names'
import { resultLine } from './practice'

// 一周复盘：计划了什么、做了什么、跳过了什么，再说几句看得出来的。全从记录里算，没有 AI。

export interface SportLine {
  sport: SportType
  name: string
  times: number
  minutes: number
  untimed: number // 几次没记时长
}
export interface WeekReview {
  from: string
  until: string
  over: boolean // 这周过完了没有
  days: number
  minutes: number
  before: { days: number; minutes: number } // 上一周
  sports: SportLine[]
  planned: number
  completed: number
  skipped: { title: string; date: string; reason: string }[]
  open: { title: string; date: string }[] // 过了日子还没做的
  highlights: { text: string; href: string }[]
  notes: string[] // 看得出来的
  next: string[] // 下周可以
  month: { from: string; sports: { sport: SportType; times: number }[]; minutes: number }[] // 最近四周
  goals: GoalView[]
}

const MERGE: Partial<Record<SportType, SportType>> = { golf_range: 'golf_practice' }
const kindOf = (a: Activity): SportType => MERGE[a.sport] ?? a.sport
const real = (a: Activity) => a.sport !== 'swing_analysis'
const inside = (from: string) => (x: { date: string }) => x.date >= from && x.date <= addDays(from, 6)

function sportsOf(list: Activity[]): SportLine[] {
  const map = new Map<SportType, SportLine>()
  for (const a of list) {
    const k = kindOf(a)
    const s = map.get(k) ?? { sport: k, name: KIND_NAME[k], times: 0, minutes: 0, untimed: 0 }
    s.times++
    if (a.minutes) s.minutes += a.minutes
    else s.untimed++
    map.set(k, s)
  }
  return [...map.values()].sort((a, b) => b.times - a.times || b.minutes - a.minutes)
}
const total = (list: Activity[]) => list.reduce((n, a) => n + (a.minutes ?? 0), 0)
const daysIn = (list: { date: string }[]) => new Set(list.map((a) => a.date)).size

export function weekReview(all: Everything, from: string): WeekReview {
  const { today, activities, data, rounds, ski } = all
  const until = addDays(from, 6)
  const mine = activities.filter(real).filter(inside(from)).filter((a) => a.date <= today)
  const before = activities.filter(real).filter(inside(addDays(from, -7)))
  // 自己点完成、没有对应记录的（拉伸、自己加的活动），也算动过
  const ticked = all.plans.filter(inside(from)).filter((p) => p.status === 'completed' && !p.matched && p.kind !== 'rest')
  const plans = all.plans.filter(inside(from)).filter((p) => p.status !== 'cancelled' && p.status !== 'suggested' && p.kind !== 'rest')
  const completed = plans.filter((p) => p.status === 'completed')
  const skipped = plans.filter((p) => p.status === 'skipped')
  const missed = plans.filter((p) => (p.status === 'planned' || p.status === 'in_progress') && p.date < today)

  const highlights: WeekReview['highlights'] = []
  for (const r of rounds.filter(inside(from))) {
    const s = stats(r)
    highlights.push({ text: [`${r.name}${r.score ? ` ${r.score} 杆` : ''}`, s.putts?.three ? `三推 ${s.putts.three} 次` : '', s.penalty ? `罚杆 ${s.penalty}` : ''].filter(Boolean).join('，'), href: `/apps/golf#r/${r.id}` })
  }
  for (const p of completed) if (p.practice && resultLine(p.practice)) highlights.push({ text: `${p.title}：${resultLine(p.practice)}`, href: `/apps/workout/coach/practice/${p.id}` })
  for (const d of ski.days.filter(inside(from))) if (d.good || d.enjoy) highlights.push({ text: [`${shortDay(d.date)}滑雪`, d.enjoy ? `开心 ${d.enjoy}/5` : '', d.good ?? ''].filter(Boolean).join('，'), href: `/apps/ski?day=${d.date}` })

  const checks = data.checkins.filter(inside(from)).filter((c) => c.date <= today)
  const tired = checks.filter((c) => (c.legs ?? 0) >= 4)
  const reasons = new Map<string, number>()
  for (const p of skipped) if (p.reason) reasons.set(p.reason, (reasons.get(p.reason) ?? 0) + 1)
  const top = [...reasons.entries()].sort((a, b) => b[1] - a[1])[0]
  const longest = longestRun(mine)

  const notes: string[] = []
  const [d0, d1] = [daysIn([...mine, ...ticked]), daysIn(before)]
  if (from <= addDays(today, -6) && d1 && d0 !== d1) notes.push(`比上一周${d0 > d1 ? '多' : '少'}动了 ${Math.abs(d0 - d1)} 天。`)
  if (tired.length) notes.push(`有 ${tired.length} 天你说腿累，是${tired.map((c) => weekdayName(c.date)).join('、')}。`)
  if (longest.length >= 4) notes.push(`${weekdayName(longest[0])}起连着动了 ${longest.length} 天。`)
  if (top && top[1] >= 2) notes.push(`跳过的有 ${top[1]} 次是因为${top[0]}。`)

  const next: string[] = []
  if (top?.[0] === '没时间' && top[1] >= 2) next.push('计划排短一点，比如 30 分钟，更容易做到。')
  if (missed.length) next.push(`还有 ${missed.length} 项过了日子没做，想做就换一天，不做就去掉。`)
  if (tired.length >= 2) next.push('滑雪或者练腿后面空一天。')
  const golf = golfFacts(rounds, until < today ? until : today)
  const chance = golf.chances[0]
  if (chance && !mine.some((a) => kindOf(a) === 'golf_practice')) next.push(`这周没练高尔夫，最值得练的是${chance.title}。`)

  return {
    from,
    until,
    over: until < today,
    days: d0,
    minutes: total(mine) + ticked.reduce((n, p) => n + (p.minutes ?? 0), 0),
    before: { days: d1, minutes: total(before) },
    sports: sportsOf(mine),
    planned: plans.length,
    completed: completed.length,
    skipped: skipped.map(({ title, date, reason }) => ({ title, date, reason })),
    open: missed.map(({ title, date }) => ({ title, date })),
    highlights: highlights.slice(0, 6),
    notes,
    next: next.slice(0, 3),
    month: [3, 2, 1, 0].map((n) => {
      const start = addDays(from, -7 * n)
      const list = activities.filter(real).filter(inside(start))
      return { from: start, sports: sportsOf(list).map(({ sport, times }) => ({ sport, times })), minutes: total(list) }
    }),
    goals: goalViews(data.goals, all).filter((g) => g.active),
  }
}

function longestRun(list: { date: string }[]): string[] {
  const days = [...new Set(list.map((a) => a.date))].sort()
  let best: string[] = []
  let run: string[] = []
  for (const d of days) {
    run = run.length && daysBetween(run[run.length - 1], d) === 1 ? [...run, d] : [d]
    if (run.length > best.length) best = run
  }
  return best
}

/** 给 AI 的一小份：只有算好的数，没有原始记录、名字和地点。 */
export function compact(all: Everything, r: WeekReview): Record<string, unknown> {
  const golf = golfFacts(all.rounds, all.today, all.data.profile.golf.target)
  const swing = [...all.swing.sessions].sort((a, b) => b.date.localeCompare(a.date))[0]
  const cut = (text: string) => text.slice(0, 80)
  return {
    today: all.today,
    week: { from: r.from, over: r.over, activeDays: r.days, minutes: r.minutes, before: r.before, sports: r.sports.map((s) => ({ name: s.name, times: s.times, minutes: s.minutes, untimed: s.untimed })), planned: r.planned, completed: r.completed, skipped: r.skipped.map((s) => ({ title: s.title, reason: s.reason })), observations: r.notes },
    fourWeeks: r.month.map((m) => ({ from: m.from, minutes: m.minutes, sports: m.sports.map((s) => `${KIND_NAME[s.sport]} ${s.times}`) })),
    golf: golf.form ? { holes: golf.form.holes, average: golf.form.average, rounds: golf.form.of, before: golf.form.was, best18: golf.best, target: golf.target, chances: golf.chances.map((c) => `${c.title}：${c.fact}`) } : null,
    practice: all.plans.filter((p) => p.practice && p.status === 'completed').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4).map((p) => ({ date: p.date, title: p.title, result: resultLine(p.practice!), worked: cut(p.practice!.keep) })),
    swing: swing ? { club: swing.club, date: swing.date, swings: swing.swings.length, view: swing.view } : null,
    ski: { days: all.ski.days.filter((d) => d.date >= addDays(all.today, -120)).length, reminders: all.ski.days.filter((d) => d.next && !d.nextDone).slice(-3).map((d) => cut(d.next!)) },
    goals: r.goals.map((g) => ({ title: g.title, now: g.now.value, target: g.target, left: g.left })),
    upcoming: all.plans.filter((p: LivePlan) => p.date >= all.today && (p.status === 'planned' || p.status === 'in_progress')).slice(0, 8).map((p) => ({ date: p.date, kind: KIND_NAME[p.kind as PlanKind], minutes: p.minutes })),
  }
}
