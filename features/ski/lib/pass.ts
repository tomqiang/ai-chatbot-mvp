// 雪票和营业时间的规则：纯函数，页面和服务器都能用。
// 日期一律用 'YYYY-MM-DD' 字符串，按西雅图本地日期算，避免时区把日子算错。

// Off-Peak 雪票（2026-27 雪季，来自雪场官网和 Tom 的截图）：
// 非高峰日全天可用；高峰日 9:00-15:00 不能用，15:00 以后可以。
// 高峰日：2026-12-26 到 2027-01-01；2027-01-02 到 02-28 的周六周日；2027-01-18；2027-02-15。
export const PASS_NAME = 'Off-Peak'
export const PASS_PRICE = 439 // Tom 买 Off-Peak 实际花的钱（美元），可在页面里改

import { HOURS_READ_ON, officialHours, type AreaId } from './hours'

export { HOURS_READ_ON }
export type { AreaId }

export const SEASON_START = '2026-12-20' // 官网日历上第一天开门
export const SEASON_END = '2027-04-25' // 官网日历上最后一个确定开门的日子（Alpental 5/1、5/2 写着「待定」）

export interface Area {
  id: AreaId
  name: string
  short: string
}

// 五个区，顺序按 Tom 最常去的排。Silver Fir 在 Central 旁边，但官网单独列时间。
export const AREAS: Area[] = [
  { id: 'west', name: 'Summit West', short: 'West' },
  { id: 'central', name: 'Summit Central', short: 'Central' },
  { id: 'silverfir', name: 'Silver Fir', short: 'Silver Fir' },
  { id: 'east', name: 'Summit East', short: 'East' },
  { id: 'alpental', name: 'Alpental', short: 'Alpental' },
]

// 假期：停车场每天收费，人也多。
const HOLIDAYS = ['2027-01-18', '2027-02-15']
const HOLIDAY_RANGE: [string, string] = ['2026-12-18', '2027-01-03']

export function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return t.toISOString().slice(0, 10)
}

/** 西雅图当天的日期 'YYYY-MM-DD'。 */
export function todayInSeattle(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

/** 西雅图现在几点，'HH:MM'。 */
export function nowInSeattle(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now)
}

export function forecastForDate<T extends { date: string | null; isDay: boolean }>(periods: T[], date: string) {
  return periods.find((p) => p.date === date && p.isDay) ?? periods.find((p) => p.date === date)
}

export function isPeakDay(date: string): boolean {
  if (date >= '2026-12-26' && date <= '2027-01-01') return true
  if (date === '2027-01-18' || date === '2027-02-15') return true
  if (date >= '2027-01-02' && date <= '2027-02-28') {
    const w = weekday(date)
    return w === 0 || w === 6
  }
  return false
}

/** 假期叫什么：圣诞新年（12/18–1/3）、马丁·路德·金纪念日（1/18）、总统日（2/15）；不是假期返回 null。 */
export function holidayName(date: string): string | null {
  if (date >= HOLIDAY_RANGE[0] && date <= HOLIDAY_RANGE[1]) return '圣诞新年假期'
  if (date === '2027-01-18') return '马丁·路德·金纪念日'
  if (date === '2027-02-15') return '总统日'
  return null
}

/** 高峰日为什么是高峰：雪场的 Off-Peak 规则里分三种。不是高峰日返回 null。 */
export function peakName(date: string): string | null {
  if (!isPeakDay(date)) return null
  if (date >= '2026-12-26' && date <= '2027-01-01') return '圣诞新年高峰日'
  if (date === '2027-01-18') return '马丁·路德·金纪念日，高峰日'
  if (date === '2027-02-15') return '总统日，高峰日'
  return '1、2 月的周末是高峰日'
}

export function isHoliday(date: string): boolean {
  return HOLIDAYS.includes(date) || (date >= HOLIDAY_RANGE[0] && date <= HOLIDAY_RANGE[1])
}

export function inSeason(date: string): boolean {
  return date >= SEASON_START && date <= SEASON_END
}

export interface AreaHours {
  area: Area
  open: boolean
  from: string
  until: string
  night: boolean // 开到 21:00 算夜场
  passFrom: string // 雪票这天在这个区几点起能用（高峰日 15:00）
  passOk: boolean // 雪票这天在这个区能不能滑上
}

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function areaHours(date: string): AreaHours[] {
  const peak = isPeakDay(date)
  return AREAS.map((area) => {
    const w = officialHours(area.id, date)
    if (!w) return { area, open: false, from: '', until: '', night: false, passFrom: '', passOk: false }
    const [from, until] = w
    const passFrom = peak && from < '15:00' ? '15:00' : from
    return { area, open: true, from, until, night: until >= '21:00', passFrom, passOk: toMinutes(until) - toMinutes(passFrom) >= 60 }
  })
}

// full：雪票全天能用；after3：高峰日 15:00 后；nopass：雪场开但雪票这天滑不上（高峰日没有区开到 16:00 以后）；closed：哪个区都不开。
export type DayStatus = 'full' | 'after3' | 'nopass' | 'closed'

export interface DayPlan {
  date: string
  status: DayStatus
  peak: boolean
  from: string // 雪票最早几点能用（并且有区开着）
  until: string // 能滑的区里最晚几点关
  hours: number // 能滑几小时
  areas: AreaHours[]
  night: boolean // 雪票能用的区里有没有夜场
  holiday: boolean
}

export function planDay(date: string): DayPlan {
  const areas = areaHours(date)
  const peak = isPeakDay(date)
  const holiday = isHoliday(date)
  const open = areas.filter((a) => a.open)
  if (!open.length) return { date, status: 'closed', peak, from: '', until: '', hours: 0, areas, night: false, holiday }
  const usable = open.filter((a) => a.passOk)
  if (!usable.length) return { date, status: 'nopass', peak, from: '', until: '', hours: 0, areas, night: false, holiday }
  const from = usable.reduce((min, a) => (a.passFrom < min ? a.passFrom : min), '23:59')
  const until = usable.reduce((max, a) => (a.until > max ? a.until : max), '00:00')
  return {
    date,
    status: peak ? 'after3' : 'full',
    peak,
    from,
    until,
    hours: Math.max(0, (toMinutes(until) - toMinutes(from)) / 60),
    areas,
    night: usable.some((a) => a.night),
    holiday,
  }
}

function names(list: AreaHours[]): string {
  return list.map((a) => a.area.short).join('、')
}

/** 给出发时间的建议，一两句话。 */
export function departureTip(plan: DayPlan): string {
  if (plan.status === 'closed') return '这天官网日历上哪个区都不开。'
  if (plan.status === 'nopass') return `${peakName(plan.date) ?? '高峰日'}，雪票 15:00 起才能用，可没有哪个区开到 16:00 以后，等于滑不上。`
  const nights = plan.areas.filter((a) => a.open && a.night)
  const w = weekday(plan.date)
  const weekend = w === 0 || w === 6 || plan.holiday
  if (plan.peak) {
    if (!nights.length) return `雪票 15:00 起能用，但这天最晚 ${plan.until} 就关门，只能滑 ${plan.hours} 小时左右，不太值得跑一趟。`
    return `雪票 15:00 起能用，${names(nights)} 开到 ${plan.until}。大约 13:30 从西雅图出门，正好赶上。`
  }
  const dayAreas = plan.areas.filter((a) => a.open && a.from <= '09:00')
  if (!dayAreas.length) return `平日白天没有区开，${names(plan.areas.filter((a) => a.open))} 从 ${plan.from} 开到 ${plan.until}，适合下班后去。`
  const holiday = holidayName(plan.date)
  const isWeekendDay = w === 0 || w === 6
  if (holiday === '圣诞新年假期' && !isWeekendDay) return '圣诞新年假期里的平日，比周末人少一些，停车场还是会满，建议 8 点前出门。'
  if (weekend) return `${holiday ? (isWeekendDay ? `${holiday}的周末` : holiday) : '周末'}人多，停车场早上很快满，建议 7:30 前出门。`
  if (nights.length) return `平日人少，白天随时去都行；下班后也能去，${names(nights)} 开到 ${plan.until}。`
  return `平日人少，9 点前到就能早点上缆车；这天最晚 ${plan.until} 关门。`
}

export const STATUS_LABEL: Record<DayStatus, string> = {
  full: '全天可滑',
  after3: '15:00 后',
  nopass: '票用不上',
  closed: '不营业',
}

export const LINKS = {
  hours: 'https://www.summitatsnoqualmie.com/hours',
  report: 'https://www.summitatsnoqualmie.com/mountain-report',
  webcams: 'https://www.summitatsnoqualmie.com/webcams',
  nightSkiing: 'https://www.summitatsnoqualmie.com/activities/night-skiing',
  wsdot: 'https://wsdot.com/travel/real-time/mountainpasses/snoqualmie',
  winterGuide: 'https://www.wsdot.wa.gov/publications/fulltext/winter/winter-driving-guide.pdf',
  nwac: 'https://nwac.us/weatherdata/',
}

export function mapsLink(origin: string): string {
  const params = new URLSearchParams({
    api: '1',
    origin: origin || 'Seattle, WA',
    destination: 'The Summit at Snoqualmie, Snoqualmie Pass, WA',
    travelmode: 'driving',
  })
  return `https://www.google.com/maps/dir/?${params.toString()}`
}
