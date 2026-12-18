import { createClient } from 'redis'
import { z } from 'zod'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'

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
export const Progress = z.object({
  rewards: z.object({
    xp: count, day: z.string().max(12), answers: count, shadows: count, streak: count, best: count,
  }).optional(),
  learned: z.array(z.string().max(64)).max(2000).default([]),
  listen: z.record(z.string().max(64), ListenMark).default({}),
  // 五十音小测：key 是「h:ka」（平假名）或「k:ka」（片假名），score 0～5，答对 +1，答错 -2。
  kana: z.record(z.string().max(16), z.object({ score: z.number().int().min(0).max(5), at: z.number() })).default({}),
  // 旧版本把听词记录放在这里，现在只用来迁移到 jp:{user}:vocab，不再写入。
  vocab: z.record(z.string().max(64), z.unknown()).optional(),
  // 每天学几个新词
  vocabNew: z.number().int().min(5).max(100).optional(),
})
export type Progress = z.infer<typeof Progress>

const key = (user: string) => `jp:${user}:progress`

export async function getProgress(user: string): Promise<Progress> {
  const raw = await (await redis()).get(key(user))
  if (!raw) return { learned: [], listen: {}, kana: {} }
  try {
    return Progress.parse(JSON.parse(raw))
  } catch {
    return { learned: [], listen: {}, kana: {} }
  }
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
})
export type VocabCard = z.infer<typeof VocabCard>
export const WordId = z.string().regex(/^v-[a-z0-9-]{1,60}$/)
export const VocabUpdate = z.object({
  id: WordId,
  card: VocabCard,
  rating: z.union([z.literal(1), z.literal(2), z.literal(3)]),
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
}

// 存一个词的新状态，并记下这次打分。同一个词有更晚的记录时不覆盖（比如两个页面同时开着）。
export async function saveVocabCard(user: string, update: VocabUpdate): Promise<VocabCard> {
  const r = await redis()
  const prevRaw = await r.hGet(vocabKey(user), update.id)
  if (prevRaw) {
    try {
      const prev = VocabCard.safeParse(JSON.parse(prevRaw))
      if (prev.success && prev.data.last > update.card.last) return prev.data
    } catch {
      // 旧值坏了，直接覆盖
    }
  }
  await r.hSet(vocabKey(user), update.id, JSON.stringify(update.card))
  await r.lPush(logKey(user), JSON.stringify({ id: update.id, r: update.rating, at: update.at }))
  await r.lTrim(logKey(user), 0, LOG_MAX - 1)
  return update.card
}
