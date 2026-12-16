// Days are plain YYYY-MM-DD strings in the user's own time zone, worked out in
// the browser, so a late-night workout lands on the right day.

export function localDay(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(day: string, n: number): string {
  const date = parseDay(day)
  date.setDate(date.getDate() + n)
  return localDay(date)
}

export function dayScore(day: string): number {
  return Number(day.replace(/-/g, ''))
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export function formatDay(day: string, withWeekday = true): string {
  const date = parseDay(day)
  const text = `${date.getMonth() + 1}月${date.getDate()}日`
  return withWeekday ? `${text} ${WEEKDAYS[date.getDay()]}` : text
}

export function relativeDayName(day: string, today: string): string {
  if (day === today) return '今天'
  if (day === addDays(today, -1)) return '昨天'
  return formatDay(day)
}

// Monday of the week that holds this day.
export function weekStart(day: string): string {
  const date = parseDay(day)
  const offset = (date.getDay() + 6) % 7
  date.setDate(date.getDate() - offset)
  return localDay(date)
}

// Whole days from a to b (b later gives a positive number).
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000)
}
