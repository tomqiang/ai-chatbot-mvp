// 日期都是 'YYYY-MM-DD'，时间都是 'HH:MM'，按档案里的时区算。加减天数只动日历，不碰时钟，
// 所以夏令时那两天不会多一天少一天。

export const HOME_ZONE = 'America/Los_Angeles'

export function dayIn(zone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export function timeIn(zone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
}

export function validZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

const utc = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

export const addDays = (day: string, n: number) => new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86_400_000)
export const weekday = (day: string) => new Date(utc(day)).getUTCDay() // 0 = 周日
/** 这天所在那一周的周一。 */
export const weekStart = (day: string) => addDays(day, -((weekday(day) + 6) % 7))

const NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
export const weekdayName = (day: string) => NAMES[weekday(day)]
export const shortDay = (day: string) => `${+day.slice(5, 7)}月${+day.slice(8)}日`

/** 今天、昨天、明天，再远的写日期。 */
export function relativeDay(day: string, today: string): string {
  const n = daysBetween(today, day)
  if (n === 0) return '今天'
  if (n === -1) return '昨天'
  if (n === -2) return '前天'
  if (n === 1) return '明天'
  if (n === 2) return '后天'
  return `${shortDay(day)}${weekdayName(day)}`
}

export const toMinutes = (time: string) => {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}
export const toTime = (minutes: number) => {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** 45 分钟、1 小时、2.5 小时、1 小时 45 分。 */
export function duration(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} 分钟`
  const h = minutes / 60
  if (Number.isInteger(h * 2)) return `${h} 小时`
  return `${Math.floor(h)} 小时 ${Math.round(minutes % 60)} 分`
}
