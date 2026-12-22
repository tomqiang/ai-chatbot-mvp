// 雪票和营业时间的规则：纯函数，页面和服务器都能用。
// 日期一律用 'YYYY-MM-DD' 字符串，按西雅图本地日期算，避免时区把日子算错。

// Off-Peak 雪票（2026-27 雪季，来自雪场官网和 Tom 的截图）：
// 非高峰日全天可用；高峰日 9:00-15:00 不能用，15:00 以后可以。
// 高峰日：2026-12-26 到 2027-01-01；2027-01-02 到 02-28 的周六周日；2027-01-18；2027-02-15。
export const PASS_NAME = 'Off-Peak'
export const PASS_PRICE = 439 // Tom 买 Off-Peak 实际花的钱（美元），可在页面里改

export const SEASON_START = '2026-12-01'
export const SEASON_END = '2027-04-25' // 预计，以雪场公布为准

export type AreaId = 'west' | 'central' | 'east' | 'alpental'

export interface Area {
  id: AreaId
  name: string
  short: string
  open: string // 白天开门
  close: string // 白天关门（没有夜场的日子）
  nightUntil: string // 有夜场时开到几点
  nightDays: number[] // 0=周日 … 6=周六，有夜场的星期
  openDays: number[] | 'all' // 哪几天营业（East 只在周末和假期）
}

// 夜场时间来自雪场「Night Skiing」页面：West 周三到周日、Central 周三到周一、Alpental 周四到周日开到 21:00。
// 白天时间雪场没有公开成能读的格式，这里按 9:00-16:00 估，以官网为准。
export const AREAS: Area[] = [
  { id: 'west', name: 'Summit West', short: 'West', open: '09:00', close: '16:00', nightUntil: '21:00', nightDays: [3, 4, 5, 6, 0], openDays: 'all' },
  { id: 'central', name: 'Summit Central', short: 'Central', open: '09:00', close: '16:00', nightUntil: '21:00', nightDays: [3, 4, 5, 6, 0, 1], openDays: 'all' },
  { id: 'east', name: 'Summit East', short: 'East', open: '09:00', close: '16:00', nightUntil: '16:00', nightDays: [], openDays: [5, 6, 0] },
  { id: 'alpental', name: 'Alpental', short: 'Alpental', open: '09:00', close: '16:00', nightUntil: '21:00', nightDays: [4, 5, 6, 0], openDays: 'all' },
]

// 夜场主要在 1、2 月，12 月假期也开；3 月只有部分区域部分日子，这里按到 3 月底算。
const NIGHT_UNTIL = '2027-03-31'

// 假期：East 也开，停车场每天收费。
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

export function isPeakDay(date: string): boolean {
  if (date >= '2026-12-26' && date <= '2027-01-01') return true
  if (date === '2027-01-18' || date === '2027-02-15') return true
  if (date >= '2027-01-02' && date <= '2027-02-28') {
    const w = weekday(date)
    return w === 0 || w === 6
  }
  return false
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
  night: boolean
}

export function areaHours(date: string): AreaHours[] {
  const w = weekday(date)
  const holiday = isHoliday(date)
  return AREAS.map((area) => {
    const open = area.openDays === 'all' || area.openDays.includes(w) || holiday
    const night = open && date <= NIGHT_UNTIL && area.nightDays.includes(w)
    return { area, open, from: area.open, until: night ? area.nightUntil : area.close, night }
  })
}

export type DayStatus = 'full' | 'after3' | 'closed'

export interface DayPlan {
  date: string
  status: DayStatus
  peak: boolean
  from: string // 雪票几点开始能用（并且雪场开着）
  until: string // 最晚的区域几点关
  hours: number // 能滑几小时
  areas: AreaHours[]
  night: boolean // 有没有区域开夜场
  holiday: boolean
}

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function planDay(date: string): DayPlan {
  const areas = areaHours(date)
  const peak = isPeakDay(date)
  const holiday = isHoliday(date)
  if (!inSeason(date)) {
    return { date, status: 'closed', peak, from: '', until: '', hours: 0, areas: areas.map((a) => ({ ...a, open: false })), night: false, holiday }
  }
  const openAreas = areas.filter((a) => a.open)
  const until = openAreas.reduce((max, a) => (a.until > max ? a.until : max), '00:00')
  const from = peak ? '15:00' : '09:00'
  const hours = Math.max(0, (toMinutes(until) - toMinutes(from)) / 60)
  return {
    date,
    status: peak ? 'after3' : 'full',
    peak,
    from,
    until,
    hours,
    areas,
    night: openAreas.some((a) => a.night),
    holiday,
  }
}

/** 给出发时间的建议，一两句话。 */
export function departureTip(plan: DayPlan): string {
  if (plan.status === 'closed') return '这天雪场不营业。'
  const w = weekday(plan.date)
  const weekend = w === 0 || w === 6 || plan.holiday
  if (plan.peak) {
    if (plan.night) return `雪票 15:00 起能用，夜场开到 ${plan.until}。大约 13:30 从西雅图出门，正好赶上。`
    return '雪票 15:00 起能用，但这天没有夜场，只能滑到 16:00 左右，不太值得跑一趟。'
  }
  if (weekend) return `${plan.holiday ? '假期' : '周末'}人多，停车场早上很快满，建议 7:30 前出门。`
  if (plan.night) return `平日人少，白天随时去都行；下班后也能去，夜场开到 ${plan.until}。`
  return '平日人少，9 点前到就能早点上缆车。'
}

export const STATUS_LABEL: Record<DayStatus, string> = {
  full: '全天可滑',
  after3: '15:00 后',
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
