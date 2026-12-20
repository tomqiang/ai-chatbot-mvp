import { createClient } from 'redis'
import { createHash } from 'crypto'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'

// 真实大模型模式的每日上限，免得 OpenAI 额度被一局游戏刷光。
// Redis：zeroday:llm:{用户哈希}:{洛杉矶日期} = 今天用了几次，两天后自动过期。

export const DAILY_LLM_LIMIT = Number(process.env.ZERODAY_DAILY_LIMIT || 150)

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
      c.on('error', (err: Error) => console.error('Zero-Day Redis error:', describeRedisError(err)))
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

function today(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
}

// 记一次；超过上限返回 false。
export async function takeLLMCall(user: string): Promise<{ ok: boolean; used: number }> {
  const who = createHash('sha256').update('zeroday:' + user).digest('hex').slice(0, 24)
  const key = `zeroday:llm:${who}:${today()}`
  const r = await redis()
  const used = await r.incr(key)
  if (used === 1) await r.expire(key, 2 * 24 * 3600)
  return { ok: used <= DAILY_LLM_LIMIT, used }
}
