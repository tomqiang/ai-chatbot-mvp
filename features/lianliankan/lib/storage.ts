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

// 键是难度（旧格式）或「难度:摆法」：不同摆法牌数不同，成绩分开记才可比。
export const Bests = z.record(z.string().regex(/^(easy|normal|hard)(:(full|stairs|blocks|ring))?$/), BestScore)
export type Bests = z.infer<typeof Bests>

export const NewResult = z.object({
  difficulty: z.enum(['easy', 'normal', 'hard']),
  layout: z.enum(['full', 'stairs', 'blocks', 'ring']).optional(),
  left: seconds,
  used: seconds,
})

const key = (user: string) => `llk:${user}:best`

export async function getBests(user: string): Promise<Bests> {
  const raw = await (await redis()).get(key(user))
  if (!raw) return {}
  // 读不懂就抛错，不要当没有成绩：下一次 recordResult 会覆盖其他难度。
  return Bests.parse(JSON.parse(raw))
}

/** Saves a finished game if it beats the best for that difficulty+layout. Atomic in Lua so two tabs can't overwrite each other. */
export async function recordResult(user: string, result: z.infer<typeof NewResult>): Promise<{ bests: Bests; record: boolean }> {
  const clean = NewResult.parse(result)
  const slot = clean.layout ? `${clean.difficulty}:${clean.layout}` : clean.difficulty
  const entry = JSON.stringify({ left: clean.left, used: clean.used, at: Date.now() })
  const out = (await (await redis()).eval(
    `
    local raw = redis.call("GET", KEYS[1])
    local bests = {}
    if raw then
      local ok, decoded = pcall(cjson.decode, raw)
      if not ok or type(decoded) ~= "table" then return redis.error_reply("best data unreadable") end
      bests = decoded
    end
    local function beats(old)
      if not old then return true end
      if tonumber(ARGV[2]) ~= old.left then return tonumber(ARGV[2]) > old.left end
      return tonumber(ARGV[3]) < old.used
    end
    local record = beats(bests[ARGV[1]])
    if record then bests[ARGV[1]] = cjson.decode(ARGV[4]) end
    -- 旧的按难度键也同步更新，老页面还能显示。
    if beats(bests[ARGV[5]]) then bests[ARGV[5]] = cjson.decode(ARGV[4]) end
    redis.call("SET", KEYS[1], cjson.encode(bests))
    return {record and 1 or 0, cjson.encode(bests)}
    `,
    { keys: [key(user)], arguments: [slot, String(clean.left), String(clean.used), entry, clean.difficulty] },
  )) as [number, string]
  return { bests: Bests.parse(JSON.parse(out[1])), record: out[0] === 1 }
}
