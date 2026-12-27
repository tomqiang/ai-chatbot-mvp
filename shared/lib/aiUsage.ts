import { AsyncLocalStorage } from 'async_hooks'
import { createHash } from 'crypto'
import { redis } from '@/features/workout/lib/storage'
import type { AppId } from '@/shared/apps'
import { laDate } from './laDate'

// 「总览」app 的数据账本：每个 app 打开了几次、最后一次打开是什么时候、
// 真实 AI 调用用了多少 token、估算花了多少钱。全部按账号哈希存 Redis，
// 和健身记录同一套隔离方式（ownerKey 的哈希公式）。
//
// Redis 布局（{u} = 账号哈希，日期是洛杉矶日期 YYYY-MM-DD）：
//   overview:last:{u}          hash，field = appId，value = 最后打开的毫秒时间戳
//   overview:open:{u}:{日期}   hash，field = appId，value = 当天打开次数（保留 400 天）
//   overview:ai:{u}:{日期}     hash，field = {appId}:calls / :in / :out /
//                              :costMicro（估算成本，微美元整数）/
//                              :unknownCost（价格未知的调用次数）（保留 400 天）
//
// 记账失败绝不能影响主功能：所有写入都吞掉错误，只打日志。

export type AiUse =
  | 'zeroday'
  | 'interrogation'
  | 'story'
  | 'diary'
  | 'parse'
  | 'coach'
  | 'analysis'
  | 'summary'
  | 'gym-chart'
  | 'sports'

// AI 用途归到哪个 app 名下，总览按 app 汇总成本。
export const AI_USE_APP: Record<AiUse, AppId> = {
  story: 'story',
  diary: 'adventure',
  parse: 'workout',
  coach: 'workout',
  analysis: 'workout',
  summary: 'workout',
  'gym-chart': 'workout',
  sports: 'workout',
  zeroday: 'zeroday',
  interrogation: 'interrogation',
}

// 估算价格（美元 / 100 万 token，输入 / 输出），2026-12 按 OpenAI 公开价记录。
// 只是估算：实际账单以 OpenAI 为准。表里没有的模型不估算，记为「价格未知」，
// 不乱猜。改价时只改这一处。
export const MODEL_PRICES: Record<string, { in: number; out: number; cachedIn?: number }> = {
  'gpt-6-sol': { in: 2, out: 10, cachedIn: 0.2 },
  'gpt-6-luna': { in: 0.1, out: 0.5 },
  'gpt-4o-mini': { in: 0.15, out: 0.6 },
  'gpt-4o': { in: 2.5, out: 10 },
  'gpt-4.1-mini': { in: 0.4, out: 1.6 },
  'gpt-4.1-nano': { in: 0.1, out: 0.4 },
  'gpt-4.1': { in: 2, out: 8 },
  'gpt-5-mini': { in: 0.25, out: 2 },
  'gpt-5-nano': { in: 0.05, out: 0.4 },
  'gpt-5': { in: 1.25, out: 10 },
  'o4-mini': { in: 1.1, out: 4.4 },
}

// 按最长前缀匹配，带日期后缀的模型名（如 gpt-4o-mini-2024-07-18）也能对上。
export function estimateCostUsd(
  model: string,
  tokensIn: number,
  tokensOut: number,
  cachedTokensIn = 0,
): number | null {
  const name = model.trim().toLowerCase()
  const key = Object.keys(MODEL_PRICES)
    .filter((k) => name === k || name.startsWith(k + '-'))
    .sort((a, b) => b.length - a.length)[0]
  if (!key) return null
  const price = MODEL_PRICES[key]
  // cached_tokens 是输入 token 的子集，按缓存价计；没记缓存价的模型按普通输入价。
  const cached = Math.min(Math.max(cachedTokensIn, 0), Math.max(tokensIn, 0))
  const fresh = Math.max(tokensIn, 0) - cached
  return (fresh * price.in + cached * (price.cachedIn ?? price.in) + tokensOut * price.out) / 1_000_000
}

export { laDate }

// 从今天往前数 n 天的洛杉矶日期，最新在前。用 UTC 正午做日期运算避开夏令时边界。
export function lastLaDates(n: number, now = new Date()): string[] {
  const [y, m, d] = laDate(now).split('-').map(Number)
  const base = Date.UTC(y, m - 1, d, 12)
  return Array.from({ length: n }, (_, i) =>
    new Date(base - i * 86_400_000).toISOString().slice(0, 10),
  )
}

function ownerHash(user: string): string {
  // 与 features/workout/lib/auth.ts 的 ownerKey 同一公式，保证同一账号对得上。
  return createHash('sha256').update('workout:' + user).digest('hex').slice(0, 32)
}

const KEEP_SECONDS = 400 * 24 * 60 * 60

// 哪个账号、哪个 app 正在调 AI。takeAiCall 一被调用就写入（要在它第一个 await 之前，
// 不然 Node 24 起调用方看不到），
// 真正拿到 OpenAI 返回时 recordAiUsage 读它记账。这样不用把 user 一层层
// 传进每个生成函数；没走 takeAiCall 的调用（比如本地 eval）不会被记账。
const aiContext = new AsyncLocalStorage<{ user: string; app: AppId; use: AiUse }>()

export function rememberAiCaller(user: string, use: AiUse): void {
  aiContext.enterWith({ user, app: AI_USE_APP[use], use })
}

export interface AiUsageLike {
  prompt_tokens?: number
  completion_tokens?: number
  input_tokens?: number
  output_tokens?: number
  prompt_tokens_details?: { cached_tokens?: number }
  input_tokens_details?: { cached_tokens?: number }
}

// 每次真实 OpenAI 调用完成后 await 它：回应一发出去，服务器可能马上暂停，放后台写会丢。
// 失败只打日志，不会抛错。
export async function recordAiUsage(model: string, usage: AiUsageLike | null | undefined): Promise<void> {
  const ctx = aiContext.getStore()
  if (!ctx || !usage) return
  const tokensIn = usage.prompt_tokens ?? usage.input_tokens ?? 0
  const tokensOut = usage.completion_tokens ?? usage.output_tokens ?? 0
  const cachedTokens = usage.prompt_tokens_details?.cached_tokens ?? usage.input_tokens_details?.cached_tokens ?? 0
  const cost = estimateCostUsd(model, tokensIn, tokensOut, cachedTokens)
  const date = laDate()
  const key = `overview:ai:${ownerHash(ctx.user)}:${date}`
  try {
    const db = await redis()
    const cached = cachedTokens
    const multi = db.multi()
    multi.hIncrBy(key, `${ctx.app}:calls`, 1)
    // 按功能再记一份（总览按 app 汇总不变），以后能看出钱花在哪个功能上。
    multi.hIncrBy(key, `${ctx.app}:${ctx.use}:calls`, 1)
    multi.hIncrBy(key, `${ctx.app}:${ctx.use}:in`, tokensIn)
    multi.hIncrBy(key, `${ctx.app}:${ctx.use}:out`, tokensOut)
    if (cached > 0) multi.hIncrBy(key, `${ctx.app}:cachedIn`, cached)
    if (cost !== null) multi.hIncrBy(key, `${ctx.app}:${ctx.use}:costMicro`, Math.round(cost * 1_000_000))
    multi.hIncrBy(key, `${ctx.app}:in`, tokensIn)
    multi.hIncrBy(key, `${ctx.app}:out`, tokensOut)
    if (cost === null) multi.hIncrBy(key, `${ctx.app}:unknownCost`, 1)
    else multi.hIncrBy(key, `${ctx.app}:costMicro`, Math.round(cost * 1_000_000))
    multi.expire(key, KEEP_SECONDS)
    await multi.exec()
  } catch (error) {
    console.error('AI 用量记账失败（不影响功能）:', error)
  }
}

// 打开一个 app 时记录。由 /api/overview/open 调用。
export async function recordAppOpen(user: string, app: AppId, now = new Date()): Promise<void> {
  const u = ownerHash(user)
  const dayKey = `overview:open:${u}:${laDate(now)}`
  const db = await redis()
  const multi = db.multi()
  multi.hSet(`overview:last:${u}`, app, String(now.getTime()))
  multi.hIncrBy(dayKey, app, 1)
  multi.expire(dayKey, KEEP_SECONDS)
  await multi.exec()
}

export interface WindowStat {
  opens: number
  aiCalls: number
  tokensIn: number
  tokensOut: number
  costUsd: number
  unknownCostCalls: number
}

export interface AppUsage {
  lastUsedAt: number | null
  today: WindowStat
  last7: WindowStat
  last30: WindowStat
}

const emptyStat = (): WindowStat => ({
  opens: 0,
  aiCalls: 0,
  tokensIn: 0,
  tokensOut: 0,
  costUsd: 0,
  unknownCostCalls: 0,
})

function num(value: string | undefined): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

// 把按日 hash 汇总成今天 / 7 天 / 30 天三档。纯函数，方便测试。
// openDays / aiDays 与 dates 一一对应（最新在前），缺失的日期传空对象。
export function summarizeUsage(
  appIds: readonly string[],
  last: Record<string, string>,
  openDays: Record<string, string>[],
  aiDays: Record<string, string>[],
): Record<string, AppUsage> {
  const out: Record<string, AppUsage> = {}
  for (const id of appIds) {
    const usage: AppUsage = {
      lastUsedAt: num(last[id]) || null,
      today: emptyStat(),
      last7: emptyStat(),
      last30: emptyStat(),
    }
    const windows: [WindowStat, number][] = [
      [usage.today, 1],
      [usage.last7, 7],
      [usage.last30, 30],
    ]
    for (const [stat, days] of windows) {
      for (let i = 0; i < Math.min(days, openDays.length); i++) {
        stat.opens += num(openDays[i][id])
      }
      for (let i = 0; i < Math.min(days, aiDays.length); i++) {
        const day = aiDays[i]
        stat.aiCalls += num(day[`${id}:calls`])
        stat.tokensIn += num(day[`${id}:in`])
        stat.tokensOut += num(day[`${id}:out`])
        stat.costUsd += num(day[`${id}:costMicro`]) / 1_000_000
        stat.unknownCostCalls += num(day[`${id}:unknownCost`])
      }
    }
    out[id] = usage
  }
  return out
}

interface UsageDay {
  open: Record<string, string>
  ai: Record<string, string>
}

// 过完两天的日子不会再变，读过一次就合成一份存着（overview:past:{u}，field = 日期），
// 以后打开总览只读最近两天，不用把 30 天各读两遍（61 次变成 6 次）。纯函数，方便测试。
export function settledDays(dates: readonly string[], past: Record<string, string>): { days: Record<string, UsageDay>; missing: string[] } {
  const days: Record<string, UsageDay> = {}
  const missing: string[] = []
  dates.forEach((date, i) => {
    if (i >= 2 && past[date]) {
      try {
        const day = JSON.parse(past[date]) as UsageDay
        if (day?.open && day?.ai) {
          days[date] = day
          return
        }
      } catch {
        // 坏了就重读
      }
    }
    missing.push(date)
  })
  return { days, missing }
}

// 总览只按 app 汇总，「{app}:{用途}:项目」那层细分不用存
function appLevel(hash: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(hash).filter(([field]) => field.split(':').length === 2))
}

// 读一个账号最近 30 天的全部用量。Redis 连不上时抛错，由页面降级展示。
export async function readUsage(
  user: string,
  appIds: readonly AppId[],
  now = new Date(),
): Promise<Record<string, AppUsage>> {
  const u = ownerHash(user)
  const dates = lastLaDates(30, now)
  const db = await redis()
  const pastKey = `overview:past:${u}`
  const [last, past] = await Promise.all([db.hGetAll(`overview:last:${u}`), db.hGetAll(pastKey)])
  const { days, missing } = settledDays(dates, past)
  const rows = await Promise.all(
    missing.map((date) => Promise.all([db.hGetAll(`overview:open:${u}:${date}`), db.hGetAll(`overview:ai:${u}:${date}`)])),
  )
  const settled: Record<string, string> = {}
  missing.forEach((date, i) => {
    days[date] = { open: rows[i][0], ai: appLevel(rows[i][1]) }
    if (dates.indexOf(date) >= 2) settled[date] = JSON.stringify(days[date])
  })
  if (Object.keys(settled).length > 0) {
    // 记不下来只是下次再多读几天，不影响这次
    await Promise.all([
      db.hSet(pastKey, settled),
      Object.keys(past).some((date) => !dates.includes(date))
        ? db.hDel(pastKey, Object.keys(past).filter((date) => !dates.includes(date)))
        : null,
    ]).catch((error) => console.error('总览的旧日子没记下来:', error))
  }
  const openDays = dates.map((date) => days[date].open)
  const aiDays = dates.map((date) => days[date].ai)
  return summarizeUsage(appIds, last, openDays, aiDays)
}

export interface AiDay {
  costMicro: number
  calls: number
  unknown: number
}

// 全站（所有受邀账号加起来）每天的 AI 花费，不分是谁花的。
// 过完两天的日子不会再变，算过一次就存成总数，以后不用每个账号每天各读一遍：
//   overview:res:ai   hash，field = 日期，value = {costMicro, calls, unknown}
const SITE_AI = 'overview:res:ai'

export function sumAiDay(hashes: Record<string, string>[]): AiDay {
  const day: AiDay = { costMicro: 0, calls: 0, unknown: 0 }
  for (const hash of hashes) {
    for (const [field, value] of Object.entries(hash)) {
      // 只加「{app}:项目」这一层；「{app}:{用途}:项目」是同一笔的细分，加了就重复。
      const parts = field.split(':')
      if (parts.length !== 2) continue
      if (parts[1] === 'costMicro') day.costMicro += num(value)
      else if (parts[1] === 'calls') day.calls += num(value)
      else if (parts[1] === 'unknownCost') day.unknown += num(value)
    }
  }
  return day
}

// dates 最新在前。
export async function readSiteAi(users: readonly string[], dates: readonly string[]): Promise<Record<string, AiDay>> {
  const db = await redis()
  const kept = await db.hGetAll(SITE_AI)
  const out: Record<string, AiDay> = {}
  const missing: string[] = []
  dates.forEach((date, i) => {
    if (i >= 2 && kept[date]) {
      try {
        out[date] = JSON.parse(kept[date]) as AiDay
        return
      } catch {
        // 坏了就重算
      }
    }
    missing.push(date)
  })
  if (users.length === 0 || missing.length === 0) return out
  // 不放进事务：这里只读，事务还要多算两次。
  const rows = await Promise.all(
    missing.map((date) => Promise.all(users.map((user) => db.hGetAll(`overview:ai:${ownerHash(user)}:${date}`)))),
  )
  const done: Record<string, string> = {}
  missing.forEach((date, i) => {
    out[date] = sumAiDay(rows[i])
    if (dates.indexOf(date) >= 2) done[date] = JSON.stringify(out[date])
  })
  if (Object.keys(done).length > 0) await db.hSet(SITE_AI, done)
  return out
}
