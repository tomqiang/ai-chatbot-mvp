import { addDays, inSeason, planDay, todayInSeattle, weekday, type DayPlan, type DayStatus } from '@/features/ski/lib/pass'
import type { DayWeather } from './schema'

// 天气都来自 Open-Meteo，不要 API Key。只发球场的坐标，不发账号信息。
const UA = 'bubuqishi.com golf app (personal use)'
const FRESH_MS = 20 * 60 * 1000
const ZONE = 'America/Los_Angeles'
const PASS = { lat: 47.4245, lon: -121.4137 } // 斯诺夸尔米山口，和滑雪 app 用同一个点
const CITY = { lat: 47.6, lon: -122.33 }

const recent = new Map<string, { at: number; data: unknown }>()

async function getJson(url: string, ms: number): Promise<unknown> {
  const hit = recent.get(url)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.data
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(ms) })
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`)
  const data = await res.json()
  if (recent.size > 200) recent.clear()
  recent.set(url, { at: Date.now(), data })
  return data
}

export interface Day extends DayWeather {
  date: string
  prob: number | null // 下雨的可能，百分比
  snow: number // 厘米
  sunrise: string // 'HH:MM'
  sunset: string
}

type Daily = Record<string, (number | string | null)[]>
const FIELDS =
  'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,snowfall_sum,sunrise,sunset'

export function readDays(json: unknown): Day[] {
  const d = (json as { daily?: Daily }).daily
  if (!d?.time) throw new Error('Open-Meteo 数据不全')
  const num = (key: string, i: number) => (typeof d[key]?.[i] === 'number' ? (d[key][i] as number) : null)
  const clock = (key: string, i: number) => String(d[key]?.[i] ?? '').slice(11, 16)
  return d.time.flatMap((date, i) => {
    const [hi, lo, code] = [num('temperature_2m_max', i), num('temperature_2m_min', i), num('weather_code', i)]
    if (hi === null || lo === null || code === null) return []
    return [
      {
        date: String(date),
        code,
        hi: Math.round(hi),
        lo: Math.round(lo),
        rain: Math.round((num('precipitation_sum', i) ?? 0) * 10) / 10,
        wind: Math.round(num('wind_speed_10m_max', i) ?? 0),
        snow: Math.round((num('snowfall_sum', i) ?? 0) * 10) / 10,
        prob: num('precipitation_probability_max', i),
        sunrise: clock('sunrise', i),
        sunset: clock('sunset', i),
      },
    ]
  })
}

export async function week(spot: { lat: number; lon: number; elevation?: number }): Promise<Day[]> {
  const q = new URLSearchParams({
    latitude: String(spot.lat),
    longitude: String(spot.lon),
    daily: FIELDS + ',precipitation_probability_max',
    forecast_days: '8',
    timezone: ZONE,
    ...(spot.elevation ? { elevation: String(spot.elevation) } : {}),
  })
  return readDays(await getJson(`https://api.open-meteo.com/v1/forecast?${q}`, 8000)).filter((d) => d.date >= todayInSeattle())
}

// 打球那天的天气，记日记时自动存下来。三个月以内用预报接口的历史，更早的用再分析数据。拿不到就算了。
export async function dayWeather(spot: { lat: number; lon: number }, date: string): Promise<DayWeather | null> {
  if (date > todayInSeattle()) return null
  try {
    const old = date < addDays(todayInSeattle(), -80)
    const q = new URLSearchParams({
      latitude: String(spot.lat),
      longitude: String(spot.lon),
      daily: FIELDS,
      start_date: date,
      end_date: date,
      timezone: ZONE,
    })
    const host = old ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast'
    const day = readDays(await getJson(`${host}?${q}`, 3000)).find((d) => d.date === date)
    return day ? { code: day.code, hi: day.hi, lo: day.lo, rain: day.rain, wind: day.wind } : null
  } catch (error) {
    console.error('Golf day weather failed:', error)
    return null
  }
}

export type Grade = 0 | 1 | 2 // 不行、凑合、合适

export function golfGrade(d: Day): Grade {
  if (d.rain >= 6 || d.hi <= 3 || d.wind >= 45 || d.snow >= 1) return 0
  return d.rain <= 1 && (d.prob ?? 0) <= 55 && d.hi >= 8 && d.wind < 30 ? 2 : 1
}

export function skiGrade(d: Day, plan: Pick<DayPlan, 'status' | 'hours'>): Grade {
  // 不开门、雪票用不上，或者只能滑一小会儿
  if (plan.status === 'closed' || plan.status === 'nopass' || plan.hours < 2.5) return 0
  const wet = d.rain >= 3 && d.snow < d.rain * 0.3 // 降水里多半是雨
  if (wet) return 0
  return plan.status === 'full' && d.hi <= 3 ? 2 : 1
}

export interface WeekendDay {
  date: string
  golf: Day & { grade: Grade }
  ski: (Day & { grade: Grade; status: DayStatus; from: string; until: string }) | null // 雪季以外是 null
  pick: 'golf' | 'ski' | 'both' | 'none'
}

/** 这个周末的日子：周六看两天，周日只剩今天。 */
export function weekendDates(today: string): string[] {
  const w = weekday(today)
  if (w === 0) return [today]
  const saturday = addDays(today, 6 - w)
  return [saturday, addDays(saturday, 1)]
}

export function compare(date: string, golf: Day, pass: Day | null): WeekendDay {
  const g = golfGrade(golf)
  const plan = inSeason(date) && pass ? planDay(date) : null
  const ski = plan && pass ? { ...pass, status: plan.status, from: plan.from, until: plan.until, grade: skiGrade(pass, plan) } : null
  const s = ski?.grade ?? 0
  const pick = g === 0 && s === 0 ? 'none' : g === s ? 'both' : g > s ? 'golf' : 'ski'
  return { date, golf: { ...golf, grade: g }, ski, pick }
}

export async function weekend(): Promise<WeekendDay[]> {
  const today = todayInSeattle()
  const dates = weekendDates(today)
  const [city, pass] = await Promise.all([
    week(CITY),
    dates.some(inSeason) ? week({ ...PASS, elevation: 1000 }).catch(() => []) : Promise.resolve([] as Day[]),
  ])
  return dates.flatMap((date) => {
    const golf = city.find((d) => d.date === date)
    return golf ? [compare(date, golf, pass.find((d) => d.date === date) ?? null)] : []
  })
}
