import { createClient } from 'redis'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'
import type { Db } from './room'

type Client = ReturnType<typeof createClient>
let client: Client | null = null
let connecting: Promise<Client> | null = null

async function open(): Promise<Client> {
  const url = process.env.REDIS_URL
  if (!url) throw new Error('REDIS_URL 没有设置。')
  const c = createClient({ url, socket: redisSocketOptions })
  c.on('error', (err: Error) => console.error('Online Redis error:', describeRedisError(err)))
  try {
    await c.connect()
  } catch (error) {
    c.disconnect().catch(() => {})
    throw toRedisFailure('无法连接 Redis', error)
  }
  return c as Client
}

async function shared(): Promise<Client> {
  if (client?.isOpen) return client
  if (!connecting) {
    connecting = open()
      .then((c) => (client = c))
      .finally(() => {
        connecting = null
      })
  }
  return connecting
}

export const db: Db = {
  async call(args) {
    return (await shared()).sendCommand(args)
  },
}

// 一条流专用的连接，用完要关。
export async function privateDb(): Promise<Db & { close(): void }> {
  const c = await open()
  return {
    call: (args) => c.sendCommand(args),
    close: () => {
      c.disconnect().catch(() => {})
    },
  }
}
