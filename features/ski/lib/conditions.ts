// 服务器上抓三个公开数据源，都不要 API Key：
//   1. WSDOT 山口路况（ArcGIS 公开图层）：I-90 Snoqualmie Pass 的路面、天气、东西向限制。
//   2. NOAA / NWS 天气预报（api.weather.gov）：山口的文字预报。
//   3. Open-Meteo：过去两天和未来 7 天的降雪量、气温，以及模型估的积雪深度。
// 任何一个失败都不影响其他的，页面上只显示那一块「暂时拿不到」并给官方链接。

const LAT = 47.4245
const LON = -121.4137
const UA = 'bubuqishi.com ski app (personal use)'
const REVALIDATE = 600 // 10 分钟

export interface Fail {
  ok: false
  error: string
}

export interface RoadReport {
  ok: true
  pass: string
  weather: string
  road: string
  updated: string | null
  directions: { dir: string; message: string }[]
  level: 'ok' | 'traction' | 'chains' | 'closed'
  summary: string
}

export interface ForecastPeriod {
  name: string
  temp: number
  unit: string
  wind: string
  short: string
  detail: string
  isDay: boolean
}

export interface Forecast {
  ok: true
  periods: ForecastPeriod[]
}

export interface SnowDay {
  date: string
  snowCm: number
  maxC: number
  minC: number
}

export interface Snow {
  ok: true
  past24Cm: number
  past48Cm: number
  depthCm: number | null
  days: SnowDay[] // 今天起未来 7 天
}

export interface Conditions {
  fetchedAt: string
  road: RoadReport | Fail
  forecast: Forecast | Fail
  snow: Snow | Fail
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json, application/geo+json' },
    next: { revalidate: REVALIDATE },
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

function fail(error: unknown): Fail {
  return { ok: false, error: error instanceof Error ? error.message : String(error) }
}

/** 把 WSDOT 的英文限制归成四档，并给一句中文。 */
export function classifyRoad(texts: string[]): { level: RoadReport['level']; summary: string } {
  const all = texts.join(' ').toLowerCase()
  if (/\bclosed\b|closure/.test(all) && !/no closures?/.test(all)) return { level: 'closed', summary: '山口封路中' }
  if (/chains required/.test(all)) {
    const awd = /except all wheel drive/.test(all)
    return { level: 'chains', summary: awd ? '需要上链（四驱除外）' : '所有车都要上链' }
  }
  if (/traction tires (advised|required)/.test(all)) {
    return { level: 'traction', summary: /required/.test(all) ? '必须用雪地胎' : '建议用雪地胎' }
  }
  return { level: 'ok', summary: '没有限制' }
}

async function getRoad(): Promise<RoadReport | Fail> {
  try {
    const q = new URLSearchParams({
      where: "PassName LIKE '%Snoqualmie%'",
      outFields: '*',
      returnGeometry: 'false',
      f: 'json',
    })
    const data = (await getJson(
      `https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoMtPassReports/FeatureServer/0/query?${q}`,
    )) as { features?: { attributes: Record<string, unknown> }[] }
    const a = data.features?.[0]?.attributes
    if (!a) throw new Error('WSDOT 没有返回 Snoqualmie 的数据')
    const str = (k: string) => (typeof a[k] === 'string' ? (a[k] as string).trim() : '')
    const directions = [
      { dir: str('TravelDirection1'), message: str('PublicMessage1') },
      { dir: str('TravelDirection2'), message: str('PublicMessage2') },
    ].filter((d) => d.dir || d.message)
    const { level, summary } = classifyRoad([str('RoadCondition'), ...directions.map((d) => d.message)])
    const date = typeof a.DisplayDate === 'number' ? new Date(a.DisplayDate).toISOString() : null
    return {
      ok: true,
      pass: str('PassName') || 'Snoqualmie Pass I-90',
      weather: str('Weather'),
      road: str('RoadCondition'),
      updated: date,
      directions,
      level,
      summary,
    }
  } catch (error) {
    return fail(error)
  }
}

async function getForecast(): Promise<Forecast | Fail> {
  try {
    const point = (await getJson(`https://api.weather.gov/points/${LAT},${LON}`)) as {
      properties?: { forecast?: string }
    }
    const url = point.properties?.forecast
    if (!url) throw new Error('NWS 没有给预报地址')
    const data = (await getJson(url)) as {
      properties?: { periods?: Record<string, unknown>[] }
    }
    const periods = (data.properties?.periods ?? []).slice(0, 6).map((p) => ({
      name: String(p.name ?? ''),
      temp: Number(p.temperature ?? 0),
      unit: String(p.temperatureUnit ?? 'F'),
      wind: String(p.windSpeed ?? ''),
      short: String(p.shortForecast ?? ''),
      detail: String(p.detailedForecast ?? ''),
      isDay: Boolean(p.isDaytime),
    }))
    if (!periods.length) throw new Error('NWS 预报是空的')
    return { ok: true, periods }
  } catch (error) {
    return fail(error)
  }
}

async function getSnow(today: string): Promise<Snow | Fail> {
  try {
    const q = new URLSearchParams({
      latitude: String(LAT),
      longitude: String(LON),
      elevation: '1000',
      daily: 'snowfall_sum,temperature_2m_max,temperature_2m_min',
      hourly: 'snowfall,snow_depth',
      past_days: '2',
      forecast_days: '7',
      timezone: 'America/Los_Angeles',
    })
    const data = (await getJson(`https://api.open-meteo.com/v1/forecast?${q}`)) as {
      daily?: { time: string[]; snowfall_sum: (number | null)[]; temperature_2m_max: (number | null)[]; temperature_2m_min: (number | null)[] }
      hourly?: { time: string[]; snowfall: (number | null)[]; snow_depth: (number | null)[] }
    }
    const d = data.daily
    const h = data.hourly
    if (!d || !h) throw new Error('Open-Meteo 数据不全')

    // 过去 24/48 小时降雪：用逐小时数据，截到现在这个小时。
    const nowHour = new Date(
      new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }),
    )
    const pad = (n: number) => String(n).padStart(2, '0')
    const nowKey = `${nowHour.getFullYear()}-${pad(nowHour.getMonth() + 1)}-${pad(nowHour.getDate())}T${pad(nowHour.getHours())}:00`
    let idx = h.time.findIndex((t) => t === nowKey)
    if (idx < 0) idx = h.time.length - 1
    const sum = (from: number) =>
      h.snowfall.slice(Math.max(0, from), idx + 1).reduce<number>((s, v) => s + (v ?? 0), 0)
    const depthM = h.snow_depth[idx]

    const days: SnowDay[] = d.time
      .map((date, i) => ({
        date,
        snowCm: Math.round((d.snowfall_sum[i] ?? 0) * 10) / 10,
        maxC: Math.round(d.temperature_2m_max[i] ?? 0),
        minC: Math.round(d.temperature_2m_min[i] ?? 0),
      }))
      .filter((day) => day.date >= today)
      .slice(0, 7)

    return {
      ok: true,
      past24Cm: Math.round(sum(idx - 23) * 10) / 10,
      past48Cm: Math.round(sum(idx - 47) * 10) / 10,
      depthCm: typeof depthM === 'number' ? Math.round(depthM * 100) : null,
      days,
    }
  } catch (error) {
    return fail(error)
  }
}

export async function getConditions(today: string): Promise<Conditions> {
  const [road, forecast, snow] = await Promise.all([getRoad(), getForecast(), getSnow(today)])
  return { fetchedAt: new Date().toISOString(), road, forecast, snow }
}
