import { addDays, weekStart } from '@/features/workout/lib/dates'
import { CARRY_DAYS, goalProgress } from '@/features/workout/lib/goals'
import { findGym, problemLabel } from '@/features/workout/lib/climb'
import { sportOf } from '@/features/workout/lib/kind'
import type { Entry, Goal, Settings } from '@/features/workout/lib/schema'

export const attributes = { gym: '力量', climb: '敏捷', golf: '专注' }
export const sports = { gym: '健身', climb: '抱石', golf: '高尔夫' }
// 滑雪在这里一直算「力量」，健身记录把它单列以后也不变，写过的故事和经验值不受影响。
const heroSport = (e: Entry): keyof typeof attributes => {
  const s = sportOf(e)
  return s === 'ski' ? 'gym' : s
}
export const xpPerSport = 20
export const nightHour = 22

export function localTime(now: Date, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const field = (key: string) => parts.find((p) => p.type === key)!.value
  const today = [field('year'), field('month'), field('day')].join('-')
  const hour = Number(field('hour'))
  return { today, hour, due: hour >= nightHour ? today : addDays(today, -1) }
}

// Only structured activity data. Never include account, raw text, notes, locations or photos.
function describe(entry: Entry, settings: Settings): string {
  const duration = entry.minutes ? ` · ${entry.minutes} 分钟` : ''
  if (entry.sport === 'gym') {
    const { exercise, sets, weightUnit } = entry.gym
    const details = sets
      .map((s) =>
        [s.weight == null ? '' : s.weight + weightUnit, s.reps == null ? '' : s.reps + '次'].filter(Boolean).join(' × ')
      )
      .filter(Boolean)
    return [exercise, ...details].join(' · ') + duration
  }
  if (entry.sport === 'climb') {
    const gym = findGym(settings, entry.climb.gym)
    return (
      '抱石 ' +
      entry.climb.problems
        .map((p) =>
          [
            problemLabel(p, gym),
            p.attempts ? `${p.attempts}次尝试` : '',
            p.sent === true ? '完攀' : p.sent === false ? '未完攀' : '结果未知',
          ]
            .filter(Boolean)
            .join(' ')
        )
        .join('、') +
      duration
    )
  }
  if (entry.sport === 'ski') return '滑雪' + duration
  const golf = entry.golf
  if (golf.mode === 'round') return `下场 ${golf.holes ?? '?'} 洞 · ${golf.score ?? '?'} 杆` + duration
  if (golf.mode === 'session') return `练球 ${golf.balls ?? '?'} 球 ${golf.clubs.join('、')}` + duration
  const carries = golf.shots.flatMap((s) => (s.carry && s.carry > 0 ? [s.carry] : []))
  const avg = carries.length ? (carries.reduce((sum, n) => sum + n, 0) / carries.length).toFixed(1) : null
  return `${golf.club} · ${golf.shots.length} 球` + (avg ? ` · 平均 carry ${avg} ${golf.distanceUnit}` : '') + duration
}

const guardians = { gym: '熔炉巨像', climb: '岩壁守卫', carry: '逆风狮鹫', days: '时钟巨鹿' }

// Derive the first crossing from evidence, never from the date someone opened the goals page.
// Weekly goals reset on Monday. A rolling average must actually cross on a shot day.
function victories(goal: Goal, rows: Entry[], settings: Settings, created: string) {
  const dates = new Set<string>()
  if (goal.kind === 'days') {
    const weeks = new Map<string, number>()
    for (const date of new Set(rows.map((e) => e.date))) {
      const week = weekStart(date)
      const count = (weeks.get(week) ?? 0) + 1
      weeks.set(week, count)
      if (count === goal.days) dates.add(date)
    }
  } else if (goal.kind === 'carry') {
    const shots = rows.filter(
      (e) =>
        e.sport === 'golf' &&
        e.golf.mode === 'range' &&
        e.golf.club === goal.club &&
        e.golf.shots.some((s) => s.carry && s.carry > 0)
    )
    let window: Entry[] = []
    for (let i = 0; i < shots.length;) {
      const date = shots[i].date
      const from = addDays(date, 1 - CARRY_DAYS)
      window = window.filter((e) => e.date >= from)
      const before = goalProgress(goal, window, settings, date).done
      while (shots[i]?.date === date) window.push(shots[i++])
      // 创建前就达标不算胜利，但也不能把创建后的再次达标吞掉：继续往后找。
      if (!before && date >= created && goalProgress(goal, window, settings, date).done) {
        dates.add(date)
        break
      }
    }
  } else {
    const first = rows.find((e) => e.date >= created && e.sport === goal.kind && goalProgress(goal, [e], settings, e.date).done)
    if (first) dates.add(first.date)
  }
  return dates
}

export function journey(
  entries: Entry[],
  goals: Goal[],
  settings: Settings,
  today: string,
  zone: string,
  moments: Record<string, string> = {},
  photos: Record<string, string> = {}
) {
  const rows = entries.filter((e) => e.date <= today).sort((a, b) => a.date.localeCompare(b.date))
  const bosses = goals.map((goal) => {
    const created = localTime(new Date(goal.createdAt), zone).today
    const { title, detail, pct, done } = goalProgress(goal, rows, settings, today)
    return {
      name: guardians[goal.kind],
      title,
      detail,
      pct,
      done,
      created,
      kind: goal.kind,
      wins: victories(goal, rows, settings, created),
    }
  })
  const groups = new Map<string, Entry[]>()
  for (const e of rows) {
    if (!groups.has(e.date)) groups.set(e.date, [])
    groups.get(e.date)!.push(e)
  }
  const stats = { gym: 0, climb: 0, golf: 0 }
  for (const [date, text] of Object.entries(moments)) {
    if (date <= today && text.trim() && !groups.has(date)) groups.set(date, [])
  }
  for (const date of Object.keys(photos)) {
    if (date <= today && photos[date] && !groups.has(date)) groups.set(date, [])
  }
  const days = [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, entries]) => {
      const kinds = [...new Set(entries.map(heroSport))]
      for (const k of kinds) stats[k]++
      const wins = bosses.filter((b) => b.created <= date && b.wins.has(date)).map((b) => b.name + ' · ' + b.title)
      return {
        date,
        kinds,
        xp: kinds.length * xpPerSport,
        wins,
        facts: entries.map((e) => describe(e, settings)),
        ...(moments[date]?.trim() ? { moment: moments[date].trim() } : {}),
        ...(photos[date] ? { photoId: photos[date] } : {}),
      }
    })
  return { stats, days, bosses, xp: days.reduce((total, d) => total + d.xp, 0) }
}

export type Journey = ReturnType<typeof journey>
export type Day = Journey['days'][number]
export function isDaily(day: Pick<Day, 'moment' | 'photoId' | 'wins'>) {
  return Boolean(day.moment || day.photoId) && !day.wins.length
}
export type Chapter = { title: string; chapter: string; next_story_state_summary: string; fingerprint: string }
export interface Diary {
  owner: string
  today: string
  zone: string
  stats: Journey['stats']
  xp: number
  bosses: Pick<Journey['bosses'][number], 'name' | 'title' | 'detail' | 'pct' | 'done'>[]
  days: (Omit<Day, 'facts'> & { title?: string })[]
  selected: Day | null
  story: string | null
  changed: boolean // records changed after this chapter was written
  start: string
  due: string | null
}
