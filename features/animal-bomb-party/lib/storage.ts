import { createClient, WatchError } from 'redis'
import { z } from 'zod'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'

// 动物爆爆派对的战绩，按登录的 Google 账号分开存。Redis 里只有一个键：
//   abp:{user}:stats   JSON：远征最高分、对战场数、一二和布布各赢几场、和电脑打的胜负。

type Client = ReturnType<typeof createClient>
let client: Client | null = null
let connecting: Promise<Client> | null = null

async function redis(): Promise<Client> {
  if (client?.isOpen) return client
  if (!connecting) {
    connecting = (async () => {
      const url = process.env.REDIS_URL
      if (!url) throw new Error('REDIS_URL 没有设置。')
      const c = createClient({ url, socket: redisSocketOptions })
      c.on('error', (err: Error) => console.error('Animal Bomb Party Redis error:', describeRedisError(err)))
      try {
        await c.connect()
      } catch (error) {
        c.disconnect().catch(() => {})
        throw error
      }
      client = c
      return c
    })()
      .catch((error) => {
        client = null
        throw toRedisFailure('无法连接 Redis', error)
      })
      .finally(() => {
        connecting = null
      })
  }
  return connecting
}

const count = z.number().int().min(0).max(1_000_000)

export const Stats = z.object({
  bestScore: count.default(0),
  matches: count.default(0),
  wins: z.object({ yier: count.default(0), bubu: count.default(0) }).default({}),
  vsComputer: z.object({ played: count.default(0), won: count.default(0) }).default({}),
  updatedAt: z.number().int().nonnegative().default(0),
})
export type Stats = z.infer<typeof Stats>

export const GameEvent = z.discriminatedUnion('type', [
  // 远征或 Boss 战结束时的得分；比原来高才会更新最高分。
  z.object({ type: z.literal('campaign'), score: count }),
  // 一场对战（几局里先赢够局数）结束。winnerIsComputer 只在和电脑打时为 true。
  z.object({
    type: z.literal('versus'),
    winner: z.enum(['yier', 'bubu']),
    vsComputer: z.boolean().default(false),
    winnerIsComputer: z.boolean().default(false),
  }),
])
export type GameEvent = z.infer<typeof GameEvent>

const key = (user: string) => `abp:${user}:stats`

export function emptyStats(): Stats {
  return Stats.parse({})
}

export function applyEvent(stats: Stats, event: GameEvent, now = Date.now()): Stats {
  const next: Stats = structuredClone(stats)
  if (event.type === 'campaign') {
    next.bestScore = Math.max(next.bestScore, event.score)
  } else {
    next.matches += 1
    next.wins[event.winner] += 1
    if (event.vsComputer) {
      next.vsComputer.played += 1
      if (!event.winnerIsComputer) next.vsComputer.won += 1
    }
  }
  next.updatedAt = now
  return next
}

export async function getStats(user: string): Promise<Stats> {
  const raw = await (await redis()).get(key(user))
  if (!raw) return emptyStats()
  try {
    return Stats.parse(JSON.parse(raw))
  } catch {
    return emptyStats()
  }
}

export async function recordEvent(user: string, event: GameEvent): Promise<Stats> {
  const clean = GameEvent.parse(event)
  const c = await redis()
  // Two tabs can finish games at the same time. Watch the key on an isolated
  // connection and retry if it changed before the write.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await c.executeIsolated(async (db) => {
        await db.watch(key(user))
        const raw = await db.get(key(user))
        let current = emptyStats()
        try {
          if (raw) current = Stats.parse(JSON.parse(raw))
        } catch {
          current = emptyStats()
        }
        const next = applyEvent(current, clean)
        await db.multi().set(key(user), JSON.stringify(next)).exec()
        return next
      })
    } catch (error) {
      if (!(error instanceof WatchError)) throw error
    }
  }
  throw new Error('战绩保存冲突，请再试一次。')
}
