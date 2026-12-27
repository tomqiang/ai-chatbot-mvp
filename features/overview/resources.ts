// 应用总览「全站资源」的数据形状和算法。页面和服务器共用，不碰数据库，方便测试。

// 免费档的上限，2026-12-26 从各家官网查的。改档或官网改了，只改这里。
export const FREE = {
  dbCommands: 500_000, // Upstash：每月命令数
  dbBytes: 250_000_000, // Upstash：数据大小
  fileBytes: 1_000_000_000, // Vercel Blob：存储
  fileOps: 2_000, // Vercel Blob：上传、列目录这类操作
}

// Vercel 自己的用量网站读不到，只能列出上限，让人去 Vercel 看。
export const VERCEL_LIMITS: { name: string; limit: string; note?: string }[] = [
  { name: '网站版本存储', limit: '10 GB', note: '每次更新网站都会多存一份。超了就可能不能再更新。' },
  { name: '运算时间', limit: '4 小时', note: '超了整个网站可能会被暂停。' },
  { name: '占用内存', limit: '360 GB·时' },
  { name: '流量', limit: '100 GB' },
  { name: '请求次数', limit: '100 万次' },
]

export interface Day {
  date: string // 洛杉矶日期
  value: number
}

// 每天多少，加起来看一个月（数据库次数、AI 花费）。
export interface Flow {
  since: string // 从哪天开始记的
  days: Day[] // 旧的在前，可能缺天，缺的就是 0
}

export interface Report {
  today: string
  db: Flow | null // null = 读不到
  files: { bytes: number; ops: number; days: Day[] } | null
  ai: (Flow & { calls: number; unknown: number }) | null // value 是美元；calls、unknown 是这个月的
}

export const NEED_DAYS = 3 // 记满几个整天才估
const RATE_DAYS = 7 // 用最近几天的速度

const toNumber = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}
export const addDays = (date: string, n: number) => new Date((toNumber(date) + n) * 86_400_000).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => toNumber(b) - toNumber(a)
export function daysInMonth(date: string): number {
  const [y, m] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export interface Trend {
  used: number
  points: Day[] // 画线用，累计值，到今天为止
  end: string // 横轴最后一天
  start: string // 横轴第一天
  guess: number | null // 横轴最后一天大约会到多少；还估不了就是 null
  wait: number // 还要再记几个整天才能估
  hit: string | null // 照这个速度哪天到上限
}

// 按月累计的走势。
export function monthTrend(flow: Flow, today: string, limit: number | null): Trend {
  const byDate = new Map(flow.days.map((d) => [d.date, d.value]))
  const start = today.slice(0, 8) + '01'
  const end = today.slice(0, 8) + String(daysInMonth(today)).padStart(2, '0')
  const from = flow.since > start ? flow.since : start
  const points: Day[] = []
  let used = 0
  for (let date = from; date <= today; date = addDays(date, 1)) {
    used += byDate.get(date) ?? 0
    points.push({ date, value: used })
  }
  // 开始记的那天和今天都不是整天，不拿来算速度。
  const whole = Math.max(0, daysBetween(flow.since, today) - 1)
  if (whole < NEED_DAYS) return { used, points, start, end, guess: null, wait: NEED_DAYS - whole, hit: overNow(used, limit, today) }

  const n = Math.min(whole, RATE_DAYS)
  let sum = 0
  for (let i = 1; i <= n; i++) sum += byDate.get(addDays(today, -i)) ?? 0
  const rate = sum / n
  let total = used + Math.max(0, rate - (byDate.get(today) ?? 0))
  let hit = overNow(used, limit, today) ?? (limit !== null && total >= limit ? today : null)
  for (let date = addDays(today, 1); date <= end; date = addDays(date, 1)) {
    total += rate
    if (!hit && limit !== null && total >= limit) hit = date
  }
  return { used, points, start, end, guess: total, wait: 0, hit }
}

const overNow = (used: number, limit: number | null, today: string) => (limit !== null && used >= limit ? today : null)

const STOCK_WINDOW = 30
const STOCK_AHEAD = 7

// 存着的东西的走势：每天是当时的大小，不是当天新增。
export function stockTrend(days: Day[], now: number, today: string, limit: number): Trend {
  const start = addDays(today, -(STOCK_WINDOW - 1))
  const end = addDays(today, STOCK_AHEAD)
  const points = [...days.filter((d) => d.date >= start && d.date < today), { date: today, value: now }]
  const first = points.find((d) => daysBetween(d.date, today) <= 14) ?? points[points.length - 1]
  const span = daysBetween(first.date, today)
  const over = overNow(now, limit, today)
  if (span < NEED_DAYS) return { used: now, points, start, end, guess: null, wait: NEED_DAYS - span, hit: over }
  const rate = (now - first.value) / span
  const left = rate > 0 ? Math.ceil((limit - now) / rate) : Infinity
  return {
    used: now,
    points,
    start,
    end,
    guess: Math.max(0, now + rate * STOCK_AHEAD),
    wait: 0,
    hit: over ?? (left <= 365 ? addDays(today, left) : null),
  }
}

export function formatCount(n: number): string {
  if (n < 10_000) return String(Math.round(n))
  const wan = n / 10_000
  return `${wan < 100 ? Number(wan.toFixed(1)) : Math.round(wan)} 万`
}

export function formatBytes(n: number): string {
  if (n >= 1_000_000_000) return `${Number((n / 1_000_000_000).toFixed(2))} GB`
  if (n >= 1_000_000) return `${Math.round(n / 1_000_000)} MB`
  if (n > 0) return `${Math.max(1, Math.round(n / 1000))} KB`
  return '0'
}

export function formatPercent(used: number, limit: number): string {
  const p = (used / limit) * 100
  if (p > 0 && p < 1) return '不到 1%'
  // 没到上限就不写 100%，免得看着像已经满了。
  return `${p < 100 ? Math.min(99, Math.round(p)) : Math.round(p)}%`
}

export const formatDay = (date: string) => `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`
