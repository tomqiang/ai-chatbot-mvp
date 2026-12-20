import { createClient } from 'redis'
import { z } from 'zod'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'

// Redis layout, under one signed-in user:
//   ski:{user}:log   JSON：滑过的日子（日期和一句备注）和设置（雪票价格、出发地）。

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
      c.on('error', (err: Error) => console.error('Ski Redis error:', describeRedisError(err)))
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

const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

export const SkiDay = z.object({
  date: DateStr,
  note: z.string().max(200).default(''),
})
export type SkiDay = z.infer<typeof SkiDay>

export const Settings = z.object({
  passPrice: z.number().min(0).max(10000).default(439),
  origin: z.string().max(200).default('Seattle, WA'),
})
export type Settings = z.infer<typeof Settings>

export const SkiLog = z.object({
  days: z.array(SkiDay).default([]),
  settings: Settings.default({}),
})
export type SkiLog = z.infer<typeof SkiLog>

export const LogChange = z.discriminatedUnion('action', [
  z.object({ action: z.literal('add'), date: DateStr, note: z.string().max(200).optional() }),
  z.object({ action: z.literal('remove'), date: DateStr }),
  z.object({ action: z.literal('settings'), passPrice: z.number().min(0).max(10000).optional(), origin: z.string().max(200).optional() }),
])
export type LogChange = z.infer<typeof LogChange>

const key = (user: string) => `ski:${user}:log`

export async function getLog(user: string): Promise<SkiLog> {
  const raw = await (await redis()).get(key(user))
  if (!raw) return SkiLog.parse({})
  try {
    return SkiLog.parse(JSON.parse(raw))
  } catch {
    return SkiLog.parse({})
  }
}

export async function changeLog(user: string, change: LogChange): Promise<SkiLog> {
  const log = await getLog(user)
  if (change.action === 'add') {
    const rest = log.days.filter((d) => d.date !== change.date)
    log.days = [...rest, { date: change.date, note: (change.note ?? '').trim() }].sort((a, b) => a.date.localeCompare(b.date))
  } else if (change.action === 'remove') {
    log.days = log.days.filter((d) => d.date !== change.date)
  } else {
    if (change.passPrice !== undefined) log.settings.passPrice = change.passPrice
    if (change.origin !== undefined) log.settings.origin = change.origin.trim() || 'Seattle, WA'
  }
  await (await redis()).set(key(user), JSON.stringify(log))
  return log
}
