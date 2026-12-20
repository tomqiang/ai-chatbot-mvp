import { createClient } from 'redis'
import { z } from 'zod'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'

// Redis layout, under one signed-in user:
//   llk:{user}:best   连连看每个难度的最好成绩，JSON：消完时还剩几秒（越多越好）、用了几秒、哪天打的。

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
      c.on('error', (err: Error) => console.error('Lianliankan Redis error:', describeRedisError(err)))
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

const seconds = z.number().int().min(0).max(24 * 3600)

export const BestScore = z.object({
  left: seconds, // 消完时倒计时还剩几秒
  used: seconds, // 用了几秒
  at: z.number().int().nonnegative(), // 哪个时间打的（毫秒）
})
export type BestScore = z.infer<typeof BestScore>

export const Bests = z.object({
  easy: BestScore.optional(),
  normal: BestScore.optional(),
  hard: BestScore.optional(),
})
export type Bests = z.infer<typeof Bests>

export const NewResult = z.object({
  difficulty: z.enum(['easy', 'normal', 'hard']),
  left: seconds,
  used: seconds,
})

const key = (user: string) => `llk:${user}:best`

export async function getBests(user: string): Promise<Bests> {
  const raw = await (await redis()).get(key(user))
  if (!raw) return {}
  try {
    return Bests.parse(JSON.parse(raw))
  } catch {
    return {}
  }
}

/** Saves a finished game if it beats the best for that difficulty. Returns all bests and whether it was a new record. */
export async function recordResult(user: string, result: z.infer<typeof NewResult>): Promise<{ bests: Bests; record: boolean }> {
  const clean = NewResult.parse(result)
  const bests = await getBests(user)
  const old = bests[clean.difficulty]
  const record = !old || clean.left > old.left || (clean.left === old.left && clean.used < old.used)
  if (record) {
    bests[clean.difficulty] = { left: clean.left, used: clean.used, at: Date.now() }
    await (await redis()).set(key(user), JSON.stringify(bests))
  }
  return { bests, record }
}
