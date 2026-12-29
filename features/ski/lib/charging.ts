// 去雪场路上的充电站。价格照 Tesla 官网各站页面「Pricing for Tesla」抄的（给 Tesla 车主的价，
// 时段图是图片，没有能直接读的公开数据），Tesla 改价后要再抄一次，并改 PRICES_READ_ON。
export const PRICES_READ_ON = '2026-12-29'
export const CONGESTION_FEE = 0.5 // 排队时的占位费，每分钟最多

export type Leg = 'up' | 'mountain' | 'back'
export interface Band {
  from: string // HH:MM，含
  until: string // HH:MM，不含；'24:00' 表示到半夜
  price: number // 美元/度
}
export interface Charger {
  id: 'ta' | 'outlets' | 'silverfir'
  leg: Leg
  name: string
  where: string // 在哪儿，一句话
  address: string
  lat: number
  lng: number
  stalls: number
  kw: number
  fast: boolean
  bands: Band[] | null // null = 官网没写价格
}

export const CHARGERS: Charger[] = [
  {
    id: 'ta',
    leg: 'up',
    name: 'North Bend TA Petro',
    where: 'I-90 exit 34，上山前最后一个超充',
    address: '46600 SE North Bend Way, North Bend, WA 98045',
    lat: 47.4680345,
    lng: -121.7163952,
    stalls: 8,
    kw: 250,
    fast: true,
    bands: [{ from: '00:00', until: '24:00', price: 0.42 }],
  },
  {
    id: 'silverfir',
    leg: 'mountain',
    name: 'Silver Fir Lodge',
    where: '雪场 Silver Fir 停车场，9 个 Tesla 目的地充电桩',
    address: '80 Tanner Way, Snoqualmie Pass, WA 98068',
    lat: 47.401691,
    lng: -121.407058,
    stalls: 9,
    kw: 11,
    fast: false,
    bands: null,
  },
  {
    id: 'outlets',
    leg: 'back',
    name: 'North Bend Outlets',
    where: 'I-90 exit 31，Premium Outlets 停车场',
    address: '461 S Fork Ave SW, North Bend, WA 98045',
    lat: 47.490898,
    lng: -121.796272,
    stalls: 24,
    kw: 325,
    fast: true,
    bands: [
      { from: '00:00', until: '10:00', price: 0.21 },
      { from: '10:00', until: '21:00', price: 0.46 },
      { from: '21:00', until: '24:00', price: 0.21 },
    ],
  },
]

export const LEG_NAME: Record<Leg, string> = { up: '去程', mountain: '山上 · 滑雪时', back: '回程' }

// 从雪场开到 North Bend 大约要多久（没堵车时），只用来估回程到站的时间
export const DRIVE_DOWN_MIN = 30

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}
const toClock = (min: number) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function bandAt(c: Charger, time: string): Band | null {
  if (!c.bands) return null
  const t = toMin(time)
  return c.bands.find((b) => toMin(b.from) <= t && t < toMin(b.until)) ?? null
}

export function cheapest(c: Charger): number | null {
  return c.bands ? Math.min(...c.bands.map((b) => b.price)) : null
}

/** 一句话说清这个站几点什么价，比如「10:00–21:00 $0.46，其余 $0.21/度」。 */
export function priceText(c: Charger): string {
  if (!c.bands) return '官网没写价格'
  const prices = [...new Set(c.bands.map((b) => b.price))]
  if (prices.length === 1) return `全天 $${prices[0].toFixed(2)}/度`
  const high = Math.max(...prices)
  const peak = c.bands.filter((b) => b.price === high)
  return `${peak.map((b) => `${b.from}–${b.until}`).join('、')} $${high.toFixed(2)}，其余 $${Math.min(...prices).toFixed(2)}/度`
}

export interface BackPlan {
  leave: string // 雪场关门
  arrive: string // 大约到站
  price: number
  cheap: boolean // 到的时候已经是最便宜的时段
  cheapFrom: string | null // 还没便宜的话，几点开始便宜
}

/** 雪场 until 关门后开下山，大约几点到回程那个站、是什么价。 */
export function backPlan(until: string, c: Charger = CHARGERS.find((x) => x.leg === 'back')!): BackPlan | null {
  if (!until || !c.bands) return null
  const arrive = toClock(toMin(until) + DRIVE_DOWN_MIN)
  const band = bandAt(c, arrive)
  const low = cheapest(c)
  if (!band || low === null) return null
  const cheap = band.price === low
  const next = cheap ? null : (c.bands.find((b) => b.price === low && toMin(b.from) > toMin(arrive))?.from ?? null)
  return { leave: until, arrive, price: band.price, cheap, cheapFrom: next }
}

export function googleNav(c: Charger): string {
  const p = new URLSearchParams({ api: '1', destination: `${c.lat},${c.lng}`, travelmode: 'driving' })
  return `https://www.google.com/maps/dir/?${p.toString()}`
}
export function appleNav(c: Charger): string {
  const p = new URLSearchParams({ daddr: `${c.lat},${c.lng}`, dirflg: 'd', q: c.name })
  return `https://maps.apple.com/?${p.toString()}`
}
