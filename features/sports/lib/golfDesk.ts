import type { Session } from '@/features/swing/lib/storage'
import { hasCard, opportunities } from '@/public/golf/review.mjs'
import type { Activity, LivePlan } from './activity'
import { clubView, type ClubView } from './clubs'
import { daysBetween } from './dates'
import { clubFacts, clubsUsed, golfFacts, sideNote, type ClubFacts, type FocusId, type GolfFacts, type Opportunity } from './golfAnalysis'
import type { Everything } from './load'
import { effects, type Effect, type PracticeFacts } from './practice'
import type { Experiment, SwingLink } from './schema'

// 高尔夫练习要的全部材料，一次给齐，页面里换时间、换方向都不用再问服务器。

export interface GolfDesk {
  today: string
  facts: PracticeFacts
  chances: Opportunity[]
  from: { id: string; name: string; date: string } | null // 从哪一场来的
  improve: FocusId[] // 设置里自己选的
  minutes: number | null
  place: string
  form: GolfFacts['form']
  target: number | null
  best: number | null
  plans: LivePlan[] // 高尔夫练习，新的在前
  practices: Pick<Activity, 'key' | 'date' | 'title' | 'detail' | 'minutes' | 'plan' | 'linked'>[]
  rounds: { id: string; key: string; date: string; name: string; score: number | null }[]
  links: SwingLink[]
  swings: Pick<Session, 'id' | 'date' | 'club' | 'view' | 'note' | 'swings'>[]
  clubs: ClubView[]
  effects: Effect[]
  experiments: Experiment[]
  missing: string[]
}

export function golfDesk(all: Everything, round: string | null): GolfDesk {
  const { today, data, entries, rounds, settings, activities, plans, swing } = all
  const golf = golfFacts(rounds, today, data.profile.golf.target)
  // 从某一场点过来的，看那一场；那场没有记分卡就看最近几场
  const one = round ? rounds.find((r) => r.id === round && hasCard(r)) : undefined
  const own = one ? (opportunities([one]) as Opportunity[]) : []
  const chances = own.length ? own : golf.chances
  const near = entries.filter((e) => daysBetween(e.date, today) <= 90)
  const used = clubsUsed(near).slice(0, 8)
  const practicePlans = plans.filter((p) => p.kind === 'golf_practice' && p.status !== 'cancelled').sort((a, b) => b.date.localeCompare(a.date))
  const clubs = used.map((c) => clubFacts(near, c, settings.distanceUnit)).filter((c): c is ClubFacts => c !== null)
  return {
    today,
    facts: { chances: chances.map(({ id, fact, rounds: n }) => ({ id, fact, rounds: n })), clubs, side: sideNote(clubs.find((c) => c.club === '1号木') ?? null), indoor: false },
    chances,
    from: one ? { id: one.id, name: one.name, date: one.date } : null,
    improve: data.profile.golf.improve,
    minutes: data.profile.golf.practiceMinutes ?? data.profile.minutes,
    place: data.profile.golf.ranges,
    form: golf.form,
    target: golf.target,
    best: golf.best,
    plans: practicePlans.slice(0, 40),
    practices: activities.filter((a) => a.sport === 'golf_range' || a.sport === 'golf_practice').slice(0, 40).map(({ key, date, title, detail, minutes, plan, linked }) => ({ key, date, title, detail, minutes, plan, linked })),
    rounds: rounds.slice(0, 20).map((r) => ({ id: r.id, key: `golf:${r.id}`, date: r.date, name: r.name, score: r.score })),
    links: data.links,
    swings: swing.sessions.slice(0, 30),
    clubs: used.map((c) => clubView(near, swing.sessions, c, settings.distanceUnit)),
    effects: effects(practicePlans, rounds),
    experiments: data.experiments.slice(0, 30),
    missing: all.missing,
  }
}
