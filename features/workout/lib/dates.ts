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

// Resolve named weekdays on the user's calendar. The parser's relative offset
// has no knowledge of the browser's current weekday or time zone.
export function workoutDate(text: string, today: string, dayOffset: number): string {
  const fallback = addDays(today, dayOffset)
  const previousWeek = text.match(/(?:^|[^上])上个?(?:周|星期|礼拜)\s*([一二三四五六日天])/)
  if (previousWeek) {
    const weekday = '一二三四五六日'.indexOf(previousWeek[1].replace('天', '日'))
    return addDays(weekStart(today), weekday - 7)
  }
  const last = text.match(/\blast\s+(mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\b/i)
  if (last) {
    const weekday = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(last[1].slice(0, 3).toLowerCase())
    const ago = (parseDay(today).getDay() - weekday + 7) % 7
    return addDays(today, -(ago || 7))
  }
  return fallback
}

// Whole days from a to b (b later gives a positive number).
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86400000)
}
