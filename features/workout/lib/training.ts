import { z } from 'zod'
import { DateString, WeightUnit, type Entry, type Settings } from './schema'
import { addDays, localDay, parseDay, weekStart } from './dates'
import { convertWeight, round } from './units'
import { findGym, problemLabel } from './climb'
import { groupSessions } from './sessions'
import { nextPlan } from './next'
import { goalProgress } from './goals'
import type { Goal } from './schema'
import type { RecordMap } from './records'

export const Routine = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(40),
    unit: WeightUnit,
    rest: z.number().int().min(30).max(600),
    moves: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(60),
          targets: z
            .array(
              z.object({
                weight: z.number().min(0).max(5000).nullable(),
                reps: z.number().int().positive().max(9999).nullable(),
              })
            )
            .min(1)
            .max(50),
        })
      )
      .min(1)
      .max(20),
  })
  .refine((r) => new Set(r.moves.map((m) => m.name.toLowerCase())).size === r.moves.length, '动作重复')
export type Routine = z.infer<typeof Routine>
export const Measurement = z
  .object({
    date: DateString.refine((d) => localDay(parseDay(d)) === d),
    kg: z.number().positive().max(700).nullable(),
    fat: z.number().min(0).max(100).nullable(),
    waist: z.number().positive().max(400).nullable(),
    chest: z.number().positive().max(400).nullable(),
    arm: z.number().positive().max(200).nullable(),
  })
  .refine((m) => [m.kg, m.fat, m.waist, m.chest, m.arm].some((v) => v !== null))
export type Measurement = z.infer<typeof Measurement>

export function routineFrom(entries: Entry[], unit: WeightUnit): Routine['moves'] {
  const moves = new Map<string, Routine['moves'][number]>()
  for (const e of entries) {
    if (e.sport !== 'gym' || e.gym.session || !e.gym.sets.length) continue
    const name = e.gym.exercise
    const move = moves.get(name.toLowerCase()) ?? { name, targets: [] }
    for (const x of e.gym.sets)
      move.targets.push({
        reps: x.reps,
        weight: x.weight === null ? null : round(convertWeight(x.weight, e.gym.weightUnit, unit)),
      })
    moves.set(name.toLowerCase(), move)
  }
  return [...moves.values()]
}

export function dashboard(entries: Entry[], goals: Goal[], settings: Settings, today: string) {
  const latest = entries.at(-1)
  const weekly = goals.find((g) => g.kind === 'days')
  const days = new Set(entries.filter((e) => e.date >= weekStart(today)).map((e) => e.date)).size
  const gym = entries.filter((e) => e.sport === 'gym' && !e.gym.session && e.gym.sets.length)
  const last = gym.at(-1)
  let suggestion = ''
  if (last?.sport === 'gym') {
    const name = last.gym.exercise
    const plan = nextPlan(gym, name, settings.weightUnit, today)
    const x = plan.suggestion
    if (x && x.reps)
      suggestion =
        name + ' · ' + (x.weight == null ? '自重' : x.weight + ' ' + settings.weightUnit) + ' × ' + x.reps + ' × ' + x.sets + ' 组'
  }
  const target = weekly ? goalProgress(weekly, entries, settings, today).detail : ''
  return { days, target, suggestion, latest: latest ? { date: latest.date, sport: latest.sport } : null }
}

export function awards(entries: Entry[], records: RecordMap, goals: Goal[]) {
  const days = new Set(entries.map((e) => e.date))
  const weeks = [...new Set(entries.map((e) => weekStart(e.date)))].sort()
  let streak = 0,
    best = 0
  weeks.forEach((w, i) => {
    streak = i && addDays(weeks[i - 1], 7) === w ? streak + 1 : 1
    best = Math.max(best, streak)
  })
  const count = Object.values(records).flat().length
  const sports = new Set(entries.map((e) => e.sport)).size
  const hits = goals.filter((g) => !!g.achievedAt).length
  return [
    { name: '第一次出发', value: days.size, need: 1, unit: '天' },
    { name: '三项全能', value: sports, need: 3, unit: '项运动' },
    { name: '周周见', value: best, need: 4, unit: '周连续训练' },
    { name: '突破自己', value: count, need: 5, unit: '次新纪录' },
    { name: '说到做到', value: hits, need: 1, unit: '个达成的目标' },
    ...[10, 30, 100, 365].map((need) => ({ name: '训练 ' + need + ' 天', value: days.size, need, unit: '天' })),
  ]
}

export function projects(entries: Entry[], settings: Settings) {
  type Visit = { date: string; attempts: number | null; sent: boolean | null; label: string; photo: string | null }
  const list = new Map<string, { name: string; gym: string; visits: Visit[] }>()
  for (const e of entries) {
    if (e.sport !== 'climb') continue
    const gym = findGym(settings, e.climb.gym)
    const place = e.climb.gym || gym?.name || '未指定场馆'
    e.climb.problems.forEach((p) => {
      if (!p.project) return
      const key = JSON.stringify([place, p.project]).toLowerCase()
      const item = list.get(key) ?? { name: p.project, gym: place, visits: [] as Visit[] }
      item.visits.push({ date: e.date, attempts: p.attempts, sent: p.sent, label: problemLabel(p, gym), photo: e.photo ? e.id : null })
      list.set(key, item)
    })
  }
  return [...list.values()]
    .map((item) => ({
      ...item,
      attempts: item.visits.reduce((n, v) => n + (v.attempts ?? 0), 0),
      first: item.visits.find((v) => v.sent)?.date,
    }))
    .sort((a, b) => Number(!!a.first) - Number(!!b.first) || b.visits.at(-1)!.date.localeCompare(a.visits.at(-1)!.date))
}

export function recentGym(entries: Entry[]) {
  const day = entries.filter((e) => e.sport === 'gym' && !e.gym.session && e.gym.sets.length).at(-1)?.date
  return (
    groupSessions(entries.filter((e) => e.date === day && e.sport === 'gym' && !e.gym.session && e.gym.sets.length))[0]?.entries ?? []
  )
}
