import type { Sport } from './constants'
import type { Entry } from './schema'

// One square of the practice calendar.
export interface CalendarDay {
  date: string
  sports: Sport[] // in the order 健身, 高尔夫, 抱石
  count: number
}

const ORDER: Sport[] = ['gym', 'golf', 'climb']

export function calendarDays(entries: Entry[]): CalendarDay[] {
  const days = new Map<string, { sports: Set<Sport>; count: number }>()
  for (const e of entries) {
    const d = days.get(e.date) ?? { sports: new Set<Sport>(), count: 0 }
    d.sports.add(e.sport)
    d.count += 1
    days.set(e.date, d)
  }
  return [...days.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, d]) => ({ date, sports: ORDER.filter((s) => d.sports.has(s)), count: d.count }))
}
