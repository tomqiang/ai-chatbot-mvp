import { createClient } from 'redis'
import { z } from 'zod'
import { cards } from './journey'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'
import { DateString } from '@/shared/lib/dateString'

// Redis layout, under one signed-in user:
//   jp:{user}:progress   学习进度，JSON：哪些句子学会了，听力练习每句听懂到什么程度，五十音每个字的分数，每天几个新词
//   jp:{user}:vocab      听词每个词的记忆状态，Redis hash：field 是词的 id，value 是 JSON。每次打分只改这一个词，
//                        词库加到几千个词也不用整包重写，旧页面存进度时也碰不到它。
//   jp:{user}:vocab-log  听词的每一次打分（最近 50000 条），以后可以按自己的记录调整记忆曲线的参数。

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
const plan = z
  .object({
    day: z.string().max(12),
    number: count,
    cursor: count,
    right: count,
    earned: count,
    previous: z.array(z.string().max(40)).max(500),
    steps: z
      .array(
        z.object({
          key: z.string().refine((key) => cards.has(key)),
          kind: z.enum(['review', 'learn', 'read', 'listen', 'retry']),
        }),
      )
      .max(3000),
  })
  .refine((s) => s.cursor <= s.steps.length)

export const Progress = z.object({
  journey: plan.optional(),
  rewards: z
    .object({
      xp: count,
      day: z.string().max(12),
      answers: count,
      shadows: count,
      streak: count,
      best: count,
    })
    .optional(),
  learned: z.array(z.string().max(64)).max(2000).default([]),
  listen: z.record(z.string().max(64), ListenMark).default({}),
  // 五十音小测：key 是「h:ka」（平假名）或「k:ka」（片假名），score 0～5，答对 +1，答错 -2。
  kana: z
    .record(
      z.string().max(16),
      z.object({
        score: z.number().int().min(0).max(5),
        at: z.number(),
        stage: count.max(7).optional(),
        due: count.optional(),
        seen: z.boolean().optional(),
      }),
    )
    .default({}),
  // 旧版本把听词记录放在这里，现在只用来迁移到 jp:{user}:vocab，不再写入。
  vocab: z.record(z.string().max(64), z.unknown()).optional(),
  // 每天学几个新词
  vocabNew: z.number().int().min(5).max(100).optional(),
  // 生词本：收藏的词 id
  vocabStar: z.array(z.string().max(64)).max(5000).optional(),
  // 目标日期（YYYY-MM-DD）：设了以后每天新词数按剩下的词和剩下的天数算
  vocabGoal: DateString.optional(),
})
export type Progress = z.infer<typeof Progress>

const key = (user: string) => `jp:${user}:progress`

export async function getProgress(user: string): Promise<Progress> {
  const raw = await (await redis()).get(key(user))
  if (!raw) return { learned: [], listen: {}, kana: {} }
  // 读不懂是错误不是空进度：返回空的话，下一次保存会把原进度整份覆盖掉。
  const data = JSON.parse(raw)
  // Discard a stale course plan independently if the curriculum changed.
  if (data.journey && !plan.safeParse(data.journey).success) delete data.journey
  return Progress.parse(data)
}

export async function saveProgress(user: string, progress: Progress): Promise<Progress> {
  const clean = Progress.parse(progress)
  clean.learned = Array.from(new Set(clean.learned))
  delete clean.vocab
  await migrateOldVocab(user)
  await (await redis()).set(key(user), JSON.stringify(clean))
  return clean
}

// ---------- 听词 ----------

// 一个词的记忆状态，见 lib/srs.ts。s 稳定性（天），d 难度，due 下次复习，last 上次复习，first 第一次学（都是毫秒）。
export const VocabCard = z.object({
  s: z.number().positive().max(100000),
  d: z.number().min(1).max(10),
  due: z.number().int().nonnegative(),
  last: z.number().int().nonnegative(),
  first: z.number().int().nonnegative(),
  reps: count,
  lapses: count,
  known: z.boolean().optional(), // 熟知：已经会的词，不再安排复习
})
export type VocabCard = z.infer<typeof VocabCard>
export const WordId = z.string().regex(/^v-[a-z0-9-]{1,60}$/)
export const VocabUpdate = z.object({
  id: WordId,
  card: VocabCard,
  correction: z.boolean().optional(),
  // 1 忘记，2 模糊，3 认识；4 标为熟知，0 取消熟知
  rating: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  at: z.number().int().nonnegative(),
})
export type VocabUpdate = z.infer<typeof VocabUpdate>

const vocabKey = (user: string) => `jp:${user}:vocab`
const logKey = (user: string) => `jp:${user}:vocab-log`
const LOG_MAX = 50000

export async function getVocab(user: string): Promise<Record<string, VocabCard>> {
  const r = await redis()
  const raw = await r.hGetAll(vocabKey(user))
  const cards: Record<string, VocabCard> = {}
  for (const [id, json] of Object.entries(raw)) {
    try {
      const card = VocabCard.safeParse(JSON.parse(json))
      if (card.success && WordId.safeParse(id).success) cards[id] = card.data
    } catch {
      // 坏掉的一条跳过，不影响别的词
    }
  }
  await migrateOldVocab(user, cards)
  return cards
}

// 旧版本把听词记录放在 jp:{user}:progress 里。读听词或存进度时先搬到 hash：只补 hash 里还没有的词，不覆盖新的。
async function migrateOldVocab(user: string, cards?: Record<string, VocabCard>) {
  const r = await redis()
  // 只迁一次：不然删掉的词卡会从 progress 里的旧字段反复复活。
  if (await r.get(`jp:${user}:vocab-migrated`)) return
  const progress = await r.get(key(user))
  if (!progress) return
  let old: Record<string, unknown> = {}
  try {
    old = (JSON.parse(progress) as { vocab?: Record<string, unknown> }).vocab ?? {}
  } catch {
    return
  }
  for (const [id, value] of Object.entries(old)) {
    const card = VocabCard.safeParse(value)
    if (!card.success || !WordId.safeParse(id).success || cards?.[id]) continue
    const added = await r.hSetNX(vocabKey(user), id, JSON.stringify(card.data))
    if (cards) {
      if (added) cards[id] = card.data
      else {
        const now = VocabCard.safeParse(JSON.parse((await r.hGet(vocabKey(user), id)) ?? 'null'))
        if (now.success) cards[id] = now.data
      }
    }
  }
  await r.set(`jp:${user}:vocab-migrated`, '1')
}

// 存一个词的新状态，并记下这次打分。同一个词有更晚的记录时不覆盖（比如两个页面同时开着）。
export async function saveVocabCard(user: string, update: VocabUpdate): Promise<VocabCard> {
  const r = await redis()
  const day = new Date(update.at).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
  const logEntry = JSON.stringify({
    id: update.id,
    r: update.rating,
    at: update.at,
    day,
    correction: update.correction || undefined,
  })
  // 检查-写入-记日志一步做完：并发打分旧状态不覆盖新状态；
  // 保存成功但响应丢失后重试（prev.last 和这次一样）不重复记日志。
  const result = (await r.eval(
    `
    local prev = redis.call("HGET", KEYS[1], ARGV[1])
    if prev then
      local ok, decoded = pcall(cjson.decode, prev)
      if ok and type(decoded) == "table" and type(decoded.last) == "number" then
        local limit = tonumber(ARGV[4]) == 0 and tonumber(ARGV[5]) or tonumber(ARGV[3])
        if decoded.last > limit then return {0, prev} end
        if tonumber(ARGV[4]) ~= 0 and decoded.last == tonumber(ARGV[3]) then return {0, prev} end
      end
    end
    redis.call("HSET", KEYS[1], ARGV[1], ARGV[2])
    redis.call("LPUSH", KEYS[2], ARGV[6])
    redis.call("LTRIM", KEYS[2], 0, tonumber(ARGV[7]) - 1)
    return {1, ARGV[2]}
    `,
    {
      keys: [vocabKey(user), logKey(user)],
      arguments: [
        update.id,
        JSON.stringify(update.card),
        String(update.card.last),
        String(update.rating),
        String(update.at),
        logEntry,
        String(LOG_MAX),
      ],
    },
  )) as [number, string]
  return VocabCard.parse(JSON.parse(result[1]))
}

// 取消熟知、而且这个词以前没学过：删掉它的记录，当回没学过的新词。
export async function removeVocabCard(user: string, id: string, at: number): Promise<void> {
  const r = await redis()
  const prev = await r.hGet(vocabKey(user), id)
  if (!prev) return
  const parsed = VocabCard.safeParse(JSON.parse(prev))
  if (!parsed.success) return // 坏数据不堵队列，也不误删
  const card = parsed.data
  if (!card.known || card.reps > 0 || card.last > at) return
  await r.hDel(vocabKey(user), id)
  await r.lPush(logKey(user), JSON.stringify({ id, r: -1, at, day: new Date(at).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }) }))
  await r.lTrim(logKey(user), 0, LOG_MAX - 1)
}

// 学习数据：按天统计新学、复习、忘记、标熟知的次数。tz 是浏览器的 getTimezoneOffset()（分钟）。
export interface VocabDay {
  day: string // YYYY-MM-DD，按用户所在时区
  fresh: number // 第一次学的词
  reviews: number // 复习（不算第一次）
  again: number // 忘记或模糊
  known: number // 标为熟知
}

export async function getVocabStats(user: string, _tz?: number): Promise<VocabDay[]> {
  const raw = await (await redis()).lRange(logKey(user), 0, -1)
  const seen = new Set<string>()
  const days = new Map<string, VocabDay>()
  // 列表里最新的在前面，倒过来按时间顺序走，才知道哪一次是第一次学
  for (let i = raw.length - 1; i >= 0; i--) {
    let e: { id?: unknown; r?: unknown; at?: unknown; day?: unknown; correction?: boolean }
    try {
      e = JSON.parse(raw[i])
    } catch {
      continue
    }
    if (typeof e.id !== 'string' || typeof e.r !== 'number' || typeof e.at !== 'number') continue
    const day =
      typeof e.day === 'string'
        ? e.day
        : new Date(e.at).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
    const row = days.get(day) ?? { day, fresh: 0, reviews: 0, again: 0, known: 0 }
    if (e.r === 4) row.known++
    else if (e.r >= 1 && e.r <= 3) {
      if (!e.correction) {
        if (seen.has(e.id)) row.reviews++
        else row.fresh++
      }
      if (e.r < 3) row.again++
      seen.add(e.id)
    } else if (e.r === -1) seen.delete(e.id) // 删掉了（没学过就标熟知又取消），以后再学算新词
    days.set(day, row)
  }
  return Array.from(days.values()).sort((a, b) => (a.day < b.day ? -1 : 1))
}
