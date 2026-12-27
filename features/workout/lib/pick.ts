import { MUSCLE_AREAS, muscleWeek, musclesFor } from './muscles'
import { addDays, weekStart } from './dates'
import { nextPlan } from './next'
import type { Entry, Settings, WeightUnit } from './schema'

// 今天练什么, worked out in code (no AI): the body areas trained least this
// week, not trained yesterday or today, and for each the gym exercises done
// most often for it lately, with the next weight and reps from the log.

export interface PickMove {
  name: string
  weight: number | null // in the chosen unit; null = bodyweight or unknown
  chooseWeight?: boolean
  reps: number | null
  sets: number
  note: string // one short line, e.g. "上次 135 × 8"
}

export interface TodayPick {
  areas: { name: string; sets: number }[]
  moves: PickMove[]
  unit: WeightUnit
}

const HISTORY_DAYS = 56
const MAX_MOVES = 4

// Used only when the log has nothing for an area yet.
const FALLBACK: Record<string, string[]> = {
  腿: ['深蹲', '腿举'],
  胸: ['卧推', '哑铃卧推'],
  背: ['高位下拉', '坐姿划船'],
  肩: ['推举', '侧平举'],
  手臂: ['二头弯举', '双杠臂屈伸'],
  核心: ['平板支撑', '举腿'],
}

const isSetsGym = (e: Entry) => e.sport === 'gym' && !e.gym.session && e.gym.sets.length > 0

// entries: the last few weeks up to and including today, any sport.
// avoid: areas to leave out (legs the day before skiing), and exercises the user never wants.
export function pickToday(entries: Entry[], settings: Settings, today: string, avoid: { areas?: string[]; moves?: string[] } = {}): TodayPick {
  const unit = settings.weightUnit
  const week = muscleWeek(
    entries.filter((e) => e.date >= weekStart(today) && e.date <= today),
    settings
  )
  // areas with a main-muscle set yesterday or today are resting
  const recent = muscleWeek(
    entries.filter((e) => e.date >= addDays(today, -1) && e.date <= today),
    settings
  )
  const areas = MUSCLE_AREAS.map((a, order) => ({
    name: a.name,
    ids: a.ids,
    order,
    sets: Math.round(a.ids.reduce((n, id) => n + week.sets[id], 0) * 10) / 10,
    resting: a.ids.some((id) => recent.items[id].some((x) => x.role !== 'secondary' && x.sets > 0)),
  }))
  const allowed = areas.filter((a) => !avoid.areas?.includes(a.name))
  const open = allowed.filter((a) => !a.resting)
  const pool = (open.length ? open : allowed).sort((a, b) => a.sets - b.sets || a.order - b.order)
  const chosen = pool.slice(0, 2)

  const history = entries.filter((e) => e.date >= addDays(today, -HISTORY_DAYS) && e.date <= today && isSetsGym(e))
  // how many days each exercise was done, by area it mainly works
  const days = new Map<string, Set<string>>()
  for (const e of history) {
    if (e.sport !== 'gym') continue
    const key = e.gym.exercise
    if (!days.has(key)) days.set(key, new Set())
    days.get(key)!.add(e.date)
  }
  const never = (avoid.moves ?? []).map((n) => n.trim().toLowerCase())
  const banned = (name: string) => never.includes(name.trim().toLowerCase())
  const used = new Set<string>()
  const perArea = chosen.length === 1 ? MAX_MOVES : MAX_MOVES / chosen.length
  const names: string[] = []
  for (const area of chosen) {
    const mine = [...days.entries()]
      .filter(([name]) => !used.has(name) && !banned(name) && (musclesFor(name, settings)?.primary ?? []).some((id) => area.ids.includes(id)))
      .sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))
      .map(([name]) => name)
    const list = mine.length ? mine : (FALLBACK[area.name] ?? []).filter((n) => !used.has(n) && !banned(n))
    for (const name of list.slice(0, perArea)) {
      used.add(name)
      names.push(name)
    }
  }

  const moves = names.map((name): PickMove => {
    const plan = nextPlan(history, name, unit, today)
    const s = plan.suggestion
    const last = plan.last
    const top = last?.sets.reduce<{ weight: number | null; reps: number | null } | null>(
      (best, x) => (best === null || (x.weight ?? 0) > (best.weight ?? 0) ? x : best),
      null
    )
    const note = top ? `上次 ${top.weight === null ? '自重' : top.weight} × ${top.reps ?? '?'}` : '还没练过'
    if (s) return { name, weight: s.weight, reps: s.reps, sets: s.sets, note }
    if (last && top) return { name, weight: top.weight, reps: top.reps, sets: last.sets.length, note }
    return { name, weight: null, chooseWeight: true, reps: 8, sets: 3, note }
  })

  return { areas: chosen.map((a) => ({ name: a.name, sets: a.sets })), moves, unit }
}
