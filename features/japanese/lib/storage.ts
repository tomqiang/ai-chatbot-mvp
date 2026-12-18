import { createClient } from 'redis'
import { z } from 'zod'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'

// Redis layout, under one signed-in user:
//   jp:{user}:progress   学习进度，JSON：哪些句子学会了，听力练习每句听懂到什么程度，五十音每个字的分数，听词每个词的记忆状态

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
      c.on('error', (err: Error) => console.error('Japanese Redis error:', describeRedisError(err)))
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

// level: 0 没听懂，1 有点印象，2 听懂了。at: 上次练习的时间（毫秒）。
export const ListenMark = z.object({ level: z.number().int().min(0).max(2), at: z.number() })

const count = z.number().int().nonnegative().safe()
export const Progress = z.object({
  rewards: z.object({
    xp: count, day: z.string().max(12), answers: count, shadows: count, streak: count, best: count,
  }).optional(),
  learned: z.array(z.string().max(64)).max(2000).default([]),
  listen: z.record(z.string().max(64), ListenMark).default({}),
  // 五十音小测：key 是「h:ka」（平假名）或「k:ka」（片假名），score 0～5，答对 +1，答错 -2。
  kana: z.record(z.string().max(16), z.object({ score: z.number().int().min(0).max(5), at: z.number() })).default({}),
  // 听词：每个词的记忆状态（见 lib/srs.ts），s 稳定性（天），d 难度，due 下次复习，last 上次复习，first 第一次学。
  vocab: z
    .record(
      z.string().max(64),
      z.object({
        s: z.number().positive().max(100000),
        d: z.number().min(1).max(10),
        due: z.number(),
        last: z.number(),
        first: z.number(),
        reps: count,
        lapses: count,
      }),
    )
    .refine((r) => Object.keys(r).length <= 3000)
    .default({}),
  // 每天学几个新词
  vocabNew: z.number().int().min(5).max(100).optional(),
})
export type Progress = z.infer<typeof Progress>

const key = (user: string) => `jp:${user}:progress`

export async function getProgress(user: string): Promise<Progress> {
  const raw = await (await redis()).get(key(user))
  if (!raw) return { learned: [], listen: {}, kana: {}, vocab: {} }
  try {
    return Progress.parse(JSON.parse(raw))
  } catch {
    return { learned: [], listen: {}, kana: {}, vocab: {} }
  }
}

export async function saveProgress(user: string, progress: Progress): Promise<Progress> {
  const clean = Progress.parse(progress)
  clean.learned = Array.from(new Set(clean.learned))
  await (await redis()).set(key(user), JSON.stringify(clean))
  return clean
}
