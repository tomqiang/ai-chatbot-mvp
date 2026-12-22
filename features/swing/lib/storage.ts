import { createClient, WatchError } from 'redis'
import { z } from 'zod'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'
import { DateString } from '@/shared/lib/dateString'

// Redis layout, under one signed-in user:
//   swing:{user}:log   JSON：每次保存的挥杆数据。只有数字，没有视频，也没有画面。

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
      c.on('error', (err: Error) => console.error('Swing Redis error:', describeRedisError(err)))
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
const Num = z.number().min(-1000).max(1000).nullable()

export const Swing = z.object({
  at: z.number().min(0).max(600),
  fixed: z.boolean().default(false),
  tempo: Num,
  back: Num,
  down: Num,
  riseTop: Num,
  headTop: Num,
  riseImpact: Num,
  headTravel: Num,
  hipTop: Num,
  chestTop: Num,
  doubt: z.boolean().default(false),
})

export const Session = z.object({
  id: z.string().min(8).max(64),
  date: DateStr,
  club: z.string().trim().min(1).max(20),
  view: z.enum(['face', 'side', 'dtl', 'other', 'unknown']),
  note: z.string().trim().max(40).default(''),
  swings: z.array(Swing).min(1).max(100),
})
export type Session = z.infer<typeof Session>

export const SwingLog = z.object({ sessions: z.array(Session).default([]) })
export type SwingLog = z.infer<typeof SwingLog>

export const LogChange = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), session: Session }),
  z.object({ action: z.literal('remove'), id: z.string().min(1).max(64) }),
])
export type LogChange = z.infer<typeof LogChange>

const MAX_SESSIONS = 1000

// Saving the same session again replaces it, so a retry never doubles it.
export function applyChange(log: SwingLog, change: LogChange): SwingLog {
  const id = change.action === 'save' ? change.session.id : change.id
  const rest = log.sessions.filter((s) => s.id !== id)
  if (change.action === 'remove') return { sessions: rest }
  if (rest.length >= MAX_SESSIONS) throw new Error('保存的次数已经到上限，先删掉几组旧的。')
  return { sessions: [change.session, ...rest].sort((a, b) => b.date.localeCompare(a.date)) }
}

const key = (user: string) => `swing:${user}:log`

export async function getLog(user: string): Promise<SwingLog> {
  const raw = await (await redis()).get(key(user))
  // Data that can't be read is an error, not an empty log: the next save would overwrite it.
  return raw ? SwingLog.parse(JSON.parse(raw)) : { sessions: [] }
}

export async function changeLog(user: string, change: LogChange): Promise<SwingLog> {
  const c = await redis()
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await c.executeIsolated(async (db) => {
        await db.watch(key(user))
        try {
          const raw = await db.get(key(user))
          const log = raw ? SwingLog.parse(JSON.parse(raw)) : { sessions: [] }
          const next = applyChange(log, change)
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
