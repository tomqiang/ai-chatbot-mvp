import { createClient } from 'redis'
import { z } from 'zod'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'

// Redis layout, under one signed-in user:
//   maze:{user}:scores   双人迷宫每一关的最好成绩。哈希：字段是「游戏:关卡」或「游戏:日期」，值是 "星数,步数"。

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
      c.on('error', (err: Error) => console.error('Maze Redis error:', describeRedisError(err)))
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

export const NewScore = z.object({
  key: z.string().regex(/^(borrow|half|push|corner):(\d{1,3}|\d{4}-\d{2}-\d{2})$/),
  stars: z.number().int().min(0).max(3),
  steps: z.number().int().min(1).max(99999),
})
export type NewScore = z.infer<typeof NewScore>

const name = (user: string) => `maze:${user}:scores`

export async function getScores(user: string): Promise<Record<string, { stars: number; steps: number }>> {
  const raw = await (await redis()).hGetAll(name(user))
  const out: Record<string, { stars: number; steps: number }> = {}
  for (const [key, value] of Object.entries(raw)) {
    const [stars, steps] = value.split(',').map(Number)
    const ok = NewScore.safeParse({ key, stars, steps })
    if (ok.success) out[key] = { stars, steps }
  }
  return out
}

/** 星数取多的，步数取少的。在 Lua 里比，两台设备同时存也不会互相盖掉。 */
export async function saveScore(user: string, score: NewScore): Promise<void> {
  await (await redis()).eval(
    `
    local stars, steps = tonumber(ARGV[2]), tonumber(ARGV[3])
    local a, b = string.match(redis.call("HGET", KEYS[1], ARGV[1]) or "", "^(%d+),(%d+)$")
    if a then
      stars = math.max(stars, tonumber(a))
      steps = math.min(steps, tonumber(b))
    end
    redis.call("HSET", KEYS[1], ARGV[1], stars .. "," .. steps)
    return 1
    `,
    { keys: [name(user)], arguments: [score.key, String(score.stars), String(score.steps)] },
  )
}
