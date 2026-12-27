// 雪季总结：都从日记里数。没记时长的那天不算进小时，也写清楚有几天没记。
import { AREAS, SEASON_START } from './pass'
import { skillName, STATE_NAME, type SkillState } from './skills'
import type { SkiDay, SkiLog } from './storage'
import { SNOW, type Snow } from './words'

/** 雪季从 7 月算到第二年 6 月，记成开始的那一年。 */
export const seasonOf = (date: string) => Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 7 ? 1 : 0)
export const seasonName = (year: number) => `${year}–${String((year + 1) % 100).padStart(2, '0')}`
export const THIS_SEASON = seasonOf(SEASON_START)
const MONTHS = [11, 12, 1, 2, 3, 4, 5]

type Day = Omit<SkiDay, 'photos'>

export interface Season {
  year: number
  days: number
  minutes: number
  timed: number // 有几天记了时长
  runs: number
  vertical: number
  perDay: number | null // 只有这个雪季知道雪票价
  perHour: number | null
  areas: { name: string; days: number }[]
  skills: { id: string; name: string; days: number }[]
  changes: { id: string; name: string; from: SkillState; to: SkillState }[]
  snow: { name: string; days: number; enjoy: number }[] // 哪种雪滑得开心，至少两天才算
  best: Day[]
  months: { month: number; days: number }[]
  enjoy: number | null
}

const mean = (list: number[]) => (list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null)

export function seasonStats(log: { days: Day[] } & Pick<SkiLog, 'settings' | 'skills'>, year: number): Season {
  const days = log.days.filter((d) => seasonOf(d.date) === year).sort((a, b) => a.date.localeCompare(b.date))
  const timed = days.filter((d) => d.minutes)
  const minutes = timed.reduce((n, d) => n + d.minutes!, 0)
  const price = year === THIS_SEASON ? log.settings.passPrice : null
  const count = (ids: string[]) => {
    const n = new Map<string, number>()
    for (const id of ids) n.set(id, (n.get(id) ?? 0) + 1)
    return [...n.entries()].sort((a, b) => b[1] - a[1])
  }
  const rated = days.filter((d) => d.enjoy)
  return {
    year,
    days: days.length,
    minutes,
    timed: timed.length,
    runs: days.reduce((n, d) => n + (d.runs ?? 0), 0),
    vertical: days.reduce((n, d) => n + (d.vertical ?? 0), 0),
    perDay: price && days.length ? Math.round(price / days.length) : null,
    // 有的天没记时长，按记了的平均补上去算不诚实，所以只在每天都记了时才给
    perHour: price && minutes && timed.length === days.length ? Math.round((price / (minutes / 60)) * 10) / 10 : null,
    areas: count(days.flatMap((d) => (d.area ? [d.area] : []))).map(([id, n]) => ({ name: AREAS.find((a) => a.id === id)?.name ?? id, days: n })),
    skills: count(days.flatMap((d) => d.skills ?? [])).map(([id, n]) => ({ id, name: skillName(id, log.skills), days: n })),
    changes: Object.entries(log.skills).flatMap(([id, r]) => {
      const mine = r.history.filter((h) => seasonOf(h.date) === year)
      if (!mine.length) return []
      const from = r.history.filter((h) => seasonOf(h.date) < year).at(-1)?.state ?? 'none'
      const to = mine.at(-1)!.state
      return from === to ? [] : [{ id, name: skillName(id, log.skills), from, to }]
    }),
    snow: (Object.keys(SNOW) as Snow[])
      .flatMap((k) => {
        const list = rated.filter((d) => d.snow?.includes(k)).map((d) => d.enjoy!)
        return list.length >= 2 ? [{ name: SNOW[k], days: list.length, enjoy: mean(list)! }] : []
      })
      .sort((a, b) => b.enjoy - a.enjoy || b.days - a.days),
    best: [...rated].filter((d) => d.enjoy! >= 4).sort((a, b) => b.enjoy! - a.enjoy! || (b.minutes ?? 0) - (a.minutes ?? 0)).slice(0, 3),
    months: MONTHS.map((month) => ({ month, days: days.filter((d) => Number(d.date.slice(5, 7)) === month).length })),
    enjoy: mean(rated.map((d) => d.enjoy!)),
  }
}

/** 有记录的雪季，新的在前；这个雪季总在。 */
export const seasons = (days: Pick<Day, 'date'>[]) => [...new Set([THIS_SEASON, ...days.map((d) => seasonOf(d.date))])].sort((a, b) => b - a)
export const changeText = (c: Season['changes'][number]) => `${c.name}从「${STATE_NAME[c.from]}」到「${STATE_NAME[c.to]}」`

/** 还没做到的「下次记住」，新的在前。 */
export const reminders = <T extends Pick<Day, 'date' | 'next' | 'nextDone'>>(days: T[]) => days.filter((d) => d.next && !d.nextDone).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3)
