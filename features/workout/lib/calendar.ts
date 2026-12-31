import type { Sport } from './constants'
import { addDays, daysBetween, localDay, parseDay, weekStart } from './dates'
import { sportOf } from './kind'
import type { Entry } from './schema'

// One square of the practice calendar.
export interface CalendarDay {
  date: string
  sports: Sport[] // in the order 健身, 高尔夫, 抱石, 滑雪
  count: number
}

const ORDER: Sport[] = ['gym', 'golf', 'climb', 'ski']

// Use the first day even when paging from a 31-day month into February.
export function monthStart(day: string, offset = 0): string {
  const date = parseDay(day)
  return localDay(new Date(date.getFullYear(), date.getMonth() + offset, 1))
}

export function monthGrid(month: string): (string | null)[] {
  const first = monthStart(month)
  const padding = daysBetween(weekStart(first), first)
  const count = daysBetween(first, monthStart(first, 1))
  return Array.from({ length: padding + count }, (_, i) => i < padding ? null : addDays(first, i - padding))
}

// calendarDays returns one row per active date, sorted oldest first.
export function practiceStats(days: CalendarDay[], sport: Sport | null) {
  let active = 0
  let longest = 0
  let streak = 0
  let previous: string | undefined
  for (const day of days) {
    if (sport && !day.sports.includes(sport)) continue
    streak = previous && daysBetween(previous, day.date) === 1 ? streak + 1 : 1
    previous = day.date
    active++
    longest = Math.max(longest, streak)
  }
  return { active, longest }
}

export function calendarDays(entries: Entry[]): CalendarDay[] {
  const days = new Map<string, { sports: Set<Sport>; count: number }>()
  for (const e of entries) {
    const d = days.get(e.date) ?? { sports: new Set<Sport>(), count: 0 }
    d.sports.add(sportOf(e))
    d.count += 1
    days.set(e.date, d)
  }
  return [...days.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, d]) => ({ date, sports: ORDER.filter((s) => d.sports.has(s)), count: d.count }))
}
