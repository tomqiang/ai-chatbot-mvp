// 服务器上抓三个公开数据源，都不要 API Key：
//   1. WSDOT 山口路况（ArcGIS 公开图层）：I-90 Snoqualmie Pass 的路面、天气、东西向限制。
//   2. NOAA / NWS 天气预报（api.weather.gov）：山口的文字预报。
//   3. Open-Meteo：过去两天和未来 7 天的降雪量、气温，以及模型估的积雪深度。
// 任何一个失败都不影响其他的，页面上只显示那一块「暂时拿不到」并给官方链接。

import { todayInSeattle } from './pass'

const LAT = 47.4245
const LON = -121.4137
const UA = 'bubuqishi.com ski app (personal use)'
const FRESH_MS = 5 * 60 * 1000 // 同一份数据最多用 5 分钟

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
  directions: { dir: string; message: string; myCar: CarVerdict }[]
  level: 'ok' | 'traction' | 'chains' | 'closed'
  summary: string
  myCar: CarVerdict
}

// 对 Tom 的四驱 Tesla Model Y 给结论。规则来自 WSDOT 冬季驾驶指南：
//   Traction tires advised：乘用车没有强制要求。
//   Traction tires required：所有乘用车都要认可的雪地胎（M+S、All Season 或雪山雪花标志，胎纹至少 1/8 英寸）。
//   Chains required on all vehicles except AWD：四驱不用装，但必须随车带链条，否则罚款。
//   Chains required on all vehicles：极端天气，四驱也必须装链。
export interface CarVerdict {
  level: 'go' | 'tires' | 'carry' | 'chains' | 'closed'
  title: string
  detail: string
}

export interface ForecastPeriod {
  date: string | null
  name: string
  temp: number | null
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
  maxC: number | null
  minC: number | null
}

export interface Snow {
  ok: true
  past24Cm: number
  past48Cm: number
  depthCm: number | null
  days: SnowDay[] // 今天起未来 7 天
}

// 实测积雪：NRCS 的 Olallie Meadows SNOTEL 测站（4010 ft，在雪场南边几英里，自动每小时测一次）。
// 新雪用积雪深度的增加量估：雪会压实，所以通常比雪场量的新雪少一点。
export interface Measured {
  ok: true
  station: string
  depthCm: number
  new24Cm: number
  new48Cm: number
  tempC: number | null
  observedAt: string // 测站本地时间 'YYYY-MM-DD HH:MM'
}

export interface Conditions {
  fetchedAt: string
  road: RoadReport | Fail
  forecast: Forecast | Fail
  snow: Snow | Fail
  measured: Measured | Fail
}

// 不用 Next 的 revalidate：它过期后会先把旧数据给出去，隔几小时再打开，看到的就是几小时前的路况。
// 这里自己记抓取时间，超过 5 分钟就等新的，拿不到就报错，绝不拿旧的顶上。
const recent = new Map<string, { at: number; data: unknown }>()

async function getJson(url: string): Promise<{ at: number; data: unknown }> {
  const hit = recent.get(url)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json, application/geo+json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const fresh = { at: Date.now(), data: await res.json() }
  recent.set(url, fresh)
  return fresh
}

function fail(error: unknown): Fail {
  return { ok: false, error: error instanceof Error ? error.message : String(error) }
}

// 只说匝道、单条车道、某个出口关闭的话先去掉，剩下的还提到关闭，才算封路。
// 「All lanes closed」「closed at exit 34」是真的封路，不会被去掉。
const LOCAL_CLOSURE =
  /\b(?:exit \d+|(?:exit \d+ )?(?:on|off)?-?\s?ramps?|(?:right|left|center|one|single|hov) lanes?|shoulders?|rest areas?|parking (?:lots?|areas?)|trailheads?|chain[- ]?up areas?)(?: (?:is|are|will be|remains?))? closed\b|\b(?:ramp|lane|shoulder) closures?\b|\bno closures?\b|\bnot closed\b|\bclosed to (?:oversize|trucks?|commercial)\b/g
// 只管超过 10,000 磅的大车的链条要求，和 Model Y 无关。
const HEAVY_CHAINS =
  /chains required (?:on|for) (?:all )?(?:vehicles|trucks)[^.;]*?\b(?:over|above) 10,?000[^.;]*|vehicles (?:over|above) 10,?000[^.;]*?chains required/g
const AWD_EXEMPT = /except(?: for| on)? (?:all|four|4)[- ]?wheel[- ]?drive|except(?: for| on)? (?:awd|4wd)/

const NEGATED = /\b(?:no|not|never)\b[^.;]*?\b(?:chains required|traction tires (?:required|advised))\b/g

function restrictions(text: string) {
  const all = text.toLowerCase().replace(NEGATED, ' ')
  const chains = /chains required/.test(all.replace(HEAVY_CHAINS, ' '))
  return {
    closed: /\bclosed\b|\bclosures?\b/.test(all.replace(LOCAL_CLOSURE, ' ')),
    chains,
    awdExempt: chains && AWD_EXEMPT.test(all),
    tires: /traction tires required/.test(all),
    advised: /traction tires advised/.test(all),
  }
}

const CAR_ORDER: CarVerdict['level'][] = ['go', 'tires', 'carry', 'chains', 'closed']

function verdictForOne(text: string): CarVerdict {
  const r = restrictions(text)
  if (r.closed) return { level: 'closed', title: '山口封路，走不了', detail: '等 WSDOT 重新开放再出发，看实时页面。' }
  if (r.chains && r.awdExempt) {
    return {
      level: 'carry',
      title: '四驱可以走，但车上必须带链条',
      detail: 'WSDOT：这一级四驱车不用装链，但必须随车携带，没带会被罚款。',
    }
  }
  if (r.chains) {
    return {
      level: 'chains',
      title: '四驱也必须装链条',
      detail: 'WSDOT：这一级所有车都要装链，包括四驱。Tesla 官方链只装后轮（19、20 寸轮），装上后限速 30 mph。',
    }
  }
  if (r.tires) {
    return {
      level: 'tires',
      title: '要有雪地胎才能走',
      detail: 'WSDOT：所有乘用车（四驱也一样）都要认可的雪地胎：侧面标 M+S、All Season 或雪山雪花标志，胎纹至少 1/8 英寸。',
    }
  }
  if (r.advised) return { level: 'go', title: '可以照常走', detail: '只是建议用雪地胎，不强制。路上有雪，开慢一点。' }
  return { level: 'go', title: '可以照常走', detail: '现在没有轮胎或链条要求。' }
}

/** 四驱车（Tom 的 Model Y）在这些限制下要做什么。每段话（每个方向）分开判断，取最严的一个。 */
export function verdictForAwd(texts: string[]): CarVerdict {
  const all = texts.filter((t) => t.trim()).map(verdictForOne)
  const strict = Math.max(0, ...all.map((v) => CAR_ORDER.indexOf(v.level)))
  // 都没有要求时，优先留下「建议用雪地胎」那一句。
  const same = all.filter((v) => CAR_ORDER.indexOf(v.level) === strict)
  return same.find((v) => v.detail.startsWith('只是建议')) ?? same[0] ?? verdictForOne('')
}

/** 把 WSDOT 的英文限制归成四档，并给一句中文。两个方向不一样时，说最严的那个。 */
export function classifyRoad(texts: string[]): { level: RoadReport['level']; summary: string } {
  const all = texts.map(restrictions)
  if (all.some((r) => r.closed)) return { level: 'closed', summary: '山口封路中' }
  const chains = all.filter((r) => r.chains)
  if (chains.length) return { level: 'chains', summary: chains.every((r) => r.awdExempt) ? '需要上链（四驱除外）' : '所有车都要上链' }
  if (all.some((r) => r.tires)) return { level: 'traction', summary: '必须用雪地胎' }
  if (all.some((r) => r.advised)) return { level: 'traction', summary: '建议用雪地胎' }
  return { level: 'ok', summary: '没有限制' }
}

type Timed<T> = { at: number; value: T | Fail }

async function getRoad(): Promise<Timed<RoadReport>> {
  try {
    const q = new URLSearchParams({
      where: "PassName LIKE '%Snoqualmie%'",
      outFields: '*',
      returnGeometry: 'false',
      f: 'json',
    })
    const { at, data: json } = await getJson(
      `https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoMtPassReports/FeatureServer/0/query?${q}`,
    )
    const data = json as { features?: { attributes: Record<string, unknown> }[] }
    const a = data.features?.[0]?.attributes
    if (!a) throw new Error('WSDOT 没有返回 Snoqualmie 的数据')
    const str = (k: string) => (typeof a[k] === 'string' ? (a[k] as string).trim() : '')
    const directions = [
      { dir: str('TravelDirection1'), message: str('PublicMessage1') },
      { dir: str('TravelDirection2'), message: str('PublicMessage2') },
    ]
      .filter((d) => d.dir || d.message)
      .map((d) => ({ ...d, myCar: verdictForAwd([d.message]) }))
    const texts = [str('RoadCondition'), ...directions.map((d) => d.message)]
    const { level, summary } = classifyRoad(texts)
    const myCar = verdictForAwd(texts)
    const date = typeof a.DisplayDate === 'number' ? new Date(a.DisplayDate).toISOString() : null
    const value: RoadReport = {
      ok: true,
      pass: str('PassName') || 'Snoqualmie Pass I-90',
      weather: str('Weather'),
      road: str('RoadCondition'),
      updated: date,
      directions,
      level,
      summary,
      myCar,
    }
    return { at, value }
  } catch (error) {
    return { at: Date.now(), value: fail(error) }
  }
}

export function periodDate(start: unknown) {
  if (typeof start !== 'string' || !Number.isFinite(Date.parse(start))) return null
  return todayInSeattle(new Date(start))
}

async function getForecast(): Promise<Timed<Forecast>> {
  try {
    const point = (await getJson(`https://api.weather.gov/points/${LAT},${LON}`)).data as {
      properties?: { forecast?: string }
    }
    const url = point.properties?.forecast
    if (!url) throw new Error('NWS 没有给预报地址')
    // 上游返回的地址只许指向 NWS 自己，不跟着跳到别的主机。
    const forecastUrl = new URL(url)
    if (forecastUrl.protocol !== 'https:' || forecastUrl.hostname !== 'api.weather.gov') throw new Error('NWS 预报地址不对')
    const { at, data: json } = await getJson(url)
    const data = json as {
      properties?: { periods?: Record<string, unknown>[] }
    }
    const periods = (data.properties?.periods ?? []).slice(0, 14).map((p) => ({
      date: periodDate(p.startTime),
      name: String(p.name ?? ''),
      temp: typeof p.temperature === 'number' ? p.temperature : null,
      unit: String(p.temperatureUnit ?? 'F'),
      wind: String(p.windSpeed ?? ''),
      short: String(p.shortForecast ?? ''),
      detail: String(p.detailedForecast ?? ''),
      isDay: Boolean(p.isDaytime),
    }))
    if (!periods.length) throw new Error('NWS 预报是空的')
    return { at, value: { ok: true, periods } }
  } catch (error) {
    return { at: Date.now(), value: fail(error) }
  }
}

const SNOTEL_CSV =
  'https://wcc.sc.egov.usda.gov/reportGenerator/view_csv/customSingleStationReport/hourly/672:WA:SNTL/-167,0/WTEQ::value,SNWD::value,PREC::value,TOBS::value'

async function getText(url: string): Promise<{ at: number; data: string }> {
  const hit = recent.get(url)
  if (hit && Date.now() - hit.at < FRESH_MS) return hit as { at: number; data: string }
  const res = await fetch(url, { headers: { 'User-Agent': UA }, cache: 'no-store', signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const fresh = { at: Date.now(), data: await res.text() }
  recent.set(url, fresh)
  return fresh
}

/** 解析 SNOTEL 的逐小时 CSV：'#' 开头是说明，第一行是表头，后面每行 日期,雪水当量,积雪(in),降水,气温(F)。 */
export function parseSnotel(csv: string): Omit<Measured, 'ok' | 'station'> {
  const rows = csv
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.startsWith('#'))
    .slice(1)
    .map((l) => l.split(','))
    .map(([date, , depth, , temp]) => ({ date: date.trim(), depth: Number.parseFloat(depth), temp: Number.parseFloat(temp) }))
    .filter((r) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r.date) && Number.isFinite(r.depth))
  if (!rows.length) throw new Error('SNOTEL 没有积雪数据')
  const last = rows[rows.length - 1]
  const lastT = Date.parse(last.date.replace(' ', 'T') + ':00Z')
  const gain = (hours: number) => {
    const since = rows.filter((r) => lastT - Date.parse(r.date.replace(' ', 'T') + ':00Z') <= hours * 3600_000)
    const low = Math.min(...since.map((r) => r.depth))
    return Math.max(0, last.depth - low)
  }
  const cm = (inch: number) => Math.round(inch * 2.54)
  return {
    depthCm: cm(last.depth),
    new24Cm: cm(gain(24)),
    new48Cm: cm(gain(48)),
    tempC: Number.isFinite(last.temp) ? Math.round(((last.temp - 32) * 5) / 9) : null,
    observedAt: last.date,
  }
}

async function getMeasured(): Promise<Timed<Measured>> {
  try {
    const { at, data } = await getText(SNOTEL_CSV)
    return { at, value: { ok: true, station: 'Olallie Meadows（4010 ft）', ...parseSnotel(data) } }
  } catch (error) {
    return { at: Date.now(), value: fail(error) }
  }
}

async function getSnow(today: string): Promise<Timed<Snow>> {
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
    const { at, data: json } = await getJson(`https://api.open-meteo.com/v1/forecast?${q}`)
    const data = json as {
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
    const idx = h.time.findIndex((t) => t === nowKey)
    // 找不到当前小时就报错，绝不拿未来几天的降雪冒充过去 24 小时。
    if (idx < 0) throw new Error('Open-Meteo 逐小时数据对不上当前时间')
    const sum = (from: number) =>
      h.snowfall.slice(Math.max(0, from), idx + 1).reduce<number>((s, v) => s + (v ?? 0), 0)
    const depthM = h.snow_depth[idx]

    const days: SnowDay[] = d.time
      .map((date, i) => ({
        date,
        snowCm: Math.round((d.snowfall_sum[i] ?? 0) * 10) / 10,
        maxC: d.temperature_2m_max[i] == null ? null : Math.round(d.temperature_2m_max[i]),
        minC: d.temperature_2m_min[i] == null ? null : Math.round(d.temperature_2m_min[i]),
      }))
      .filter((day) => day.date >= today)
      .slice(0, 7)

    const value: Snow = {
      ok: true,
      past24Cm: Math.round(sum(idx - 23) * 10) / 10,
      past48Cm: Math.round(sum(idx - 47) * 10) / 10,
      depthCm: typeof depthM === 'number' ? Math.round(depthM * 100) : null,
      days,
    }
    return { at, value }
  } catch (error) {
    return { at: Date.now(), value: fail(error) }
  }
}

export async function getConditions(today: string): Promise<Conditions> {
  const [road, forecast, snow, measured] = await Promise.all([getRoad(), getForecast(), getSnow(today), getMeasured()])
  // 页面写的更新时间取几份里最早抓的那份，不拿「现在」充数。
  const fetchedAt = new Date(Math.min(road.at, forecast.at, snow.at, measured.at)).toISOString()
  return { fetchedAt, road: road.value, forecast: forecast.value, snow: snow.value, measured: measured.value }
}
