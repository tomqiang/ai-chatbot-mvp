import { createClient, WatchError } from 'redis'
import { z } from 'zod'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'
import { DateString } from '@/shared/lib/dateString'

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

const DateStr = DateString

const AreaIdSchema = z.enum(['west', 'central', 'silverfir', 'east', 'alpental'])
const Minutes = z.number().int().min(0).max(1440).nullable()

export const SkiDay = z.object({
  date: DateStr,
  note: z.string().max(200).default(''),
  area: AreaIdSchema.nullable().optional(), // 在哪个区滑的
  minutes: Minutes.optional(), // 滑了多久
  workoutId: z.string().max(64).optional(), // 同步到健身记录的那条记录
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
  z.object({
    action: z.literal('add'),
    date: DateStr,
    note: z.string().max(200).optional(),
    area: AreaIdSchema.nullable().optional(),
    minutes: Minutes.optional(),
  }),
  z.object({ action: z.literal('remove'), date: DateStr }),
  z.object({ action: z.literal('settings'), passPrice: z.number().min(0).max(10000).optional(), origin: z.string().max(200).optional() }),
])
export type LogChange = z.infer<typeof LogChange>

const key = (user: string) => `ski:${user}:log`

export async function getLog(user: string): Promise<SkiLog> {
  const raw = await (await redis()).get(key(user))
  if (!raw) return SkiLog.parse({})
  // 读不懂就抛错，不要当空日志：下一次 changeLog 会把原记录整份覆盖掉。
  return SkiLog.parse(JSON.parse(raw))
}

export function applyLogChange(log: SkiLog, change: LogChange, workoutId?: string): SkiLog {
  const next: SkiLog = { days: [...log.days], settings: { ...log.settings } }
  if (change.action === 'add') {
    const rest = next.days.filter((d) => d.date !== change.date)
    const day: SkiDay = {
      date: change.date,
      note: (change.note ?? '').trim(),
      area: change.area ?? null,
      minutes: change.minutes ?? null,
      ...(workoutId ? { workoutId } : {}),
    }
    next.days = [...rest, day].sort((a, b) => a.date.localeCompare(b.date))
  } else if (change.action === 'remove') {
    next.days = next.days.filter((d) => d.date !== change.date)
  } else {
    if (change.passPrice !== undefined) next.settings.passPrice = change.passPrice
    if (change.origin !== undefined) next.settings.origin = change.origin.trim() || 'Seattle, WA'
  }
  return next
}

export async function changeLog(user: string, change: LogChange, workoutId?: string): Promise<SkiLog> {
  const c = await redis()
  // WATCH 重试：两个页面同时改时不互相覆盖。
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await c.executeIsolated(async (db) => {
        await db.watch(key(user))
        try {
          const raw = await db.get(key(user))
          const log = raw ? SkiLog.parse(JSON.parse(raw)) : SkiLog.parse({})
          const next = applyLogChange(log, change, workoutId)
          await db.multi().set(key(user), JSON.stringify(next)).exec()
          return next
        } finally {
          await db.unwatch().catch(() => {})
        }
      })
    } catch (error) {
      if (!(error instanceof WatchError) || attempt === 4) throw error
    }
  }
  throw new Error('保存冲突，请重试。')
}
