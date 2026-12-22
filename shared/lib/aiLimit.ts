import { createHash } from 'crypto'
import { redis } from '@/features/workout/lib/storage'
import { rememberAiCaller, type AiUse } from './aiUsage'

export type { AiUse }

// 整个网站共用的 AI 每日上限，按账号算，免得哪个页面出错或玩过头把 OpenAI 额度刷光。
// 两个游戏合起来另有一个小一点的上限，这样玩游戏不会把健身、日记和故事的次数占完。
// Redis：ai:calls:{用户哈希}:{洛杉矶日期}，hash，field 是 total、game 和每个功能各用了几次，两天后自动过期。

const limit = (name: string, fallback: number) => {
  const n = Number(process.env[name])
  return Number.isInteger(n) && n > 0 ? n : fallback
}
export const AI_DAILY_LIMIT = limit('AI_DAILY_LIMIT', 300)
export const AI_GAME_LIMIT = limit('AI_GAME_DAILY_LIMIT', limit('ZERODAY_DAILY_LIMIT', 150))

const GAMES = ['zeroday', 'interrogation'] as const

export class AiLimitError extends Error {}

export function aiKey(user: string, now = new Date()) {
  const who = createHash('sha256').update('ai:' + user).digest('hex').slice(0, 24)
  return `ai:calls:${who}:${now.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })}`
}

// 查上限和记次数在一步里做完，同时来的请求不会一起溜过去；被拦下的不算次数。
const TAKE = `
local total = tonumber(redis.call("HGET", KEYS[1], "total") or "0")
local game = tonumber(redis.call("HGET", KEYS[1], "game") or "0")
if ARGV[2] == "1" and game >= tonumber(ARGV[4]) then return 2 end
if total >= tonumber(ARGV[3]) then return 1 end
redis.call("HINCRBY", KEYS[1], "total", 1)
redis.call("HINCRBY", KEYS[1], ARGV[1], 1)
if ARGV[2] == "1" then redis.call("HINCRBY", KEYS[1], "game", 1) end
redis.call("EXPIRE", KEYS[1], 172800)
return 0`

// 真正要调用 AI 之前调用一次。超过上限就抛 AiLimitError，message 可以直接给用户看。
// 不能写成 async：记住调用者这一步必须在调用方的同步流程里做，Node 24 起在 await 之后
// 写入的上下文传不回调用方，应用总览就一笔也记不到。
export function takeAiCall(user: string, use: AiUse): Promise<void> {
  rememberAiCaller(user, use)
  return take(user, use)
}

async function take(user: string, use: AiUse): Promise<void> {
  const game = (GAMES as readonly string[]).includes(use)
  const result = await (await redis()).eval(TAKE, {
    keys: [aiKey(user)],
    arguments: [use, game ? '1' : '0', String(AI_DAILY_LIMIT), String(AI_GAME_LIMIT)],
  })
  if (result === 2) throw new AiLimitError(`今天游戏里的真实 AI 次数用完了（两个游戏合起来每天 ${AI_GAME_LIMIT} 次），先用离线模式。`)
  if (result === 1) throw new AiLimitError(`今天的 AI 次数用完了（全站每天 ${AI_DAILY_LIMIT} 次），明天再来。`)
}
