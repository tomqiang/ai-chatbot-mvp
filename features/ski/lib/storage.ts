import { createClient, WatchError } from 'redis'
import { z } from 'zod'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'
import { DateString } from '@/shared/lib/dateString'
import { deletePhoto, readPhoto, savePhoto } from '@/features/workout/lib/photos'
import { MAX_PHOTO_CHARS } from '@/features/workout/lib/constants'
import { knownSkill, SKILL_STATES } from './skills'
import { CROWDS, keys, SNOW, TERRAIN, VISIBILITY } from './words'

// Redis layout, under one signed-in user:
//   ski:{user}:log   JSON：滑过的日子、技能自评和设置（雪票价格、出发地、双板还是单板）。
// 照片在私有的 Blob 里，只能登录后从 /api/ski/photo/[date]/[id] 读。

type Client = ReturnType<typeof createClient>
let client: Client | null = null
let connecting: Promise<Client> | null = null

export async function redis(): Promise<Client> {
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

const five = z.number().int().min(1).max(5).nullable().optional()
const line = (max: number) => z.string().trim().max(max).optional()
const SkillId = z.string().min(1).max(40)
const n200 = z.number().int().min(0).max(200)
export const MAX_PHOTOS = 4 // 一天最多几张
const MAX_ALL_PHOTOS = 120 // 照片和健身、球场、素材库共用一个免费额度

/** 滑完想多记的，全都可以不填。 */
export const DayMore = z.object({
  runs: z.number().int().min(0).max(200).nullable().optional(), // 几趟
  levelRuns: z.object({ green: n200, blue: n200, black: n200, double: n200 }).partial().optional(), // 数趟数时各难度几趟
  vertical: z.number().int().min(0).max(100000).nullable().optional(), // 垂直落差，英尺（雪场和常见的滑雪 app 都用英尺）
  terrain: z.array(z.enum(keys(TERRAIN))).max(5).optional(),
  snow: z.array(z.enum(keys(SNOW))).max(4).optional(),
  visibility: z.enum(keys(VISIBILITY)).nullable().optional(),
  crowds: z.enum(keys(CROWDS)).nullable().optional(),
  gear: line(120),
  skills: z.array(SkillId).max(20).optional(),
  confidence: five, // 5 = 很有把握
  enjoy: five, // 5 = 很开心
  legs: five, // 5 = 很累
  effort: five, // 5 = 很费力
  good: line(300),
  hard: line(300),
  next: line(300), // 下次记住
  nextDone: z.boolean().optional(),
})
export type DayMore = z.infer<typeof DayMore>
export const MORE_KEYS = Object.keys(DayMore.shape) as (keyof DayMore)[]

export const SkiDay = z.object({
  date: DateStr,
  note: z.string().max(200).default(''),
  area: AreaIdSchema.nullable().optional(), // 在哪个区滑的
  minutes: Minutes.optional(), // 滑了多久
  workoutId: z.string().max(64).optional(), // 同步到健身记录的那条记录
  syncId: z.string().uuid().optional(), // 写进健身记录时用的送达编号：重试多少次都只有一条
  owed: z.boolean().optional(), // 健身记录那边还没写成，要再试
  gone: z.boolean().optional(), // 健身记录里那条被用户删了，不自动补回来
  made: z.literal('workout').optional(), // 这天是在健身记录里记的，日记里没单独写过
  photos: z.array(z.object({ id: z.string().uuid(), photo: z.object({ url: z.string(), pathname: z.string() }) })).optional(),
}).merge(DayMore)
export type SkiDay = z.infer<typeof SkiDay>

const State = z.enum(SKILL_STATES)
export const SkillRecord = z.object({
  state: State.default('none'),
  note: z.string().trim().max(300).default(''),
  coach: z.string().trim().max(300).default(''), // 教练说的
  goal: z.boolean().default(false), // 这个雪季想练
  history: z.array(z.object({ date: DateStr, state: State })).max(60).default([]), // 自评改过几次
  custom: z.string().trim().min(1).max(30).optional(), // 自己加的技能，名字在这里
  board: z.enum(['ski', 'snowboard']).optional(),
})
export type SkillRecord = z.infer<typeof SkillRecord>

export const Settings = z.object({
  board: z.enum(['ski', 'snowboard']).default('ski'),
  passPrice: z.number().min(0).max(10000).default(439),
  origin: z.string().max(200).default('Seattle, WA'),
})
export type Settings = z.infer<typeof Settings>

export const SkiLog = z.object({
  days: z.array(SkiDay).default([]),
  settings: Settings.default({}),
  skills: z.record(SkillId, SkillRecord).default({}),
  drops: z.array(z.string().max(64)).optional(), // 滑雪这边删了、健身记录那边还没删掉的
  seen: z.array(z.string().uuid()).optional(), // 从健身记录收过的送达编号：离线重发不会再加一遍
})
export type SkiLog = z.infer<typeof SkiLog>

export const LogChange = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('add'),
    date: DateStr,
    note: z.string().max(200).optional(),
    area: AreaIdSchema.nullable().optional(),
    minutes: Minutes.optional(),
    more: DayMore.optional(), // 没带的保持原样
  }),
  z.object({ action: z.literal('next'), date: DateStr, done: z.boolean() }), // 「下次记住」做到了
  z.object({ action: z.literal('skill'), id: SkillId, date: DateStr, state: State.optional(), note: z.string().trim().max(300).optional(), coach: z.string().trim().max(300).optional(), goal: z.boolean().optional() }),
  z.object({ action: z.literal('add-skill'), id: z.string().uuid(), name: z.string().trim().min(1, '写一下名字').max(30), board: z.enum(['ski', 'snowboard']) }),
  z.object({ action: z.literal('drop-skill'), id: z.string().uuid() }),
  z.object({ action: z.literal('photo'), date: DateStr, id: z.string().uuid(), image: z.string().max(MAX_PHOTO_CHARS).regex(/^data:image\/jpeg;base64,/, '照片格式不对') }),
  z.object({ action: z.literal('drop-photo'), date: DateStr, id: z.string().uuid() }),
  z.object({ action: z.literal('remove'), date: DateStr }),
  z.object({ action: z.literal('sync') }), // 把没写进健身记录的再写一次
  z.object({ action: z.literal('relink'), date: DateStr }), // 健身记录里那条删了，重新记一条
  z.object({ action: z.literal('settings'), passPrice: z.number().min(0).max(10000).optional(), origin: z.string().max(200).optional(), board: z.enum(['ski', 'snowboard']).optional() }),
])
export type LogChange = z.infer<typeof LogChange>

const key = (user: string) => `ski:${user}:log`

export async function getLog(user: string): Promise<SkiLog> {
  const raw = await (await redis()).get(key(user))
  if (!raw) return SkiLog.parse({})
  // 读不懂就抛错，不要当空日志：下一次 changeLog 会把原记录整份覆盖掉。
  return SkiLog.parse(JSON.parse(raw))
}

export class SkiError extends Error {}
const MAX_CUSTOM = 20

type Edit = Extract<LogChange, { action: 'add' | 'next' | 'remove' | 'settings' | 'skill' | 'add-skill' | 'drop-skill' }>
export const isEdit = (c: LogChange): c is Edit => ['add', 'next', 'remove', 'settings', 'skill', 'add-skill', 'drop-skill'].includes(c.action)

export function applyLogChange(log: SkiLog, change: Edit, syncId?: string): SkiLog {
  const next: SkiLog = { ...log, days: [...log.days], settings: { ...log.settings }, skills: { ...log.skills } }
  if (change.action === 'add') {
    const old = next.days.find((d) => d.date === change.date)
    const day: SkiDay = {
      ...old,
      date: change.date,
      note: (change.note ?? '').trim(),
      area: change.area ?? null,
      minutes: change.minutes ?? null,
      ...change.more,
      // 换了一句新的提醒，就当还没做到
      ...(change.more?.next !== undefined && change.more.next !== old?.next ? { nextDone: undefined } : {}),
      ...(old?.gone ? {} : { owed: true, syncId: old?.syncId ?? syncId }),
    }
    next.days = [...next.days.filter((d) => d !== old), day].sort((a, b) => a.date.localeCompare(b.date))
  } else if (change.action === 'remove') {
    const old = next.days.find((d) => d.date === change.date)
    next.days = next.days.filter((d) => d !== old)
    if (old?.workoutId && !old.gone) next.drops = [...new Set([...(next.drops ?? []), old.workoutId])]
  } else if (change.action === 'next') {
    next.days = next.days.map((d) => (d.date === change.date ? { ...d, nextDone: change.done || undefined } : d))
  } else if (change.action === 'skill') {
    const old = SkillRecord.parse(log.skills[change.id] ?? {})
    if (!knownSkill(change.id, log.skills)) throw new SkiError('没有这个技能。')
    const { state, note, coach, goal, date } = change
    // 同一天改来改去只留最后一次
    const history = state && state !== old.state ? [...old.history.filter((h) => h.date !== date), { date, state }].slice(-60) : old.history
    next.skills[change.id] = { ...old, state: state ?? old.state, note: note ?? old.note, coach: coach ?? old.coach, goal: goal ?? old.goal, history }
  } else if (change.action === 'add-skill') {
    if (log.skills[change.id]) return log
    if (Object.values(log.skills).filter((r) => r.custom).length >= MAX_CUSTOM) throw new SkiError(`自己加的技能最多 ${MAX_CUSTOM} 个。`)
    next.skills[change.id] = SkillRecord.parse({ custom: change.name, board: change.board })
  } else if (change.action === 'drop-skill') {
    if (!log.skills[change.id]?.custom) return log
    delete next.skills[change.id]
    next.days = next.days.map((d) => (d.skills?.includes(change.id) ? { ...d, skills: d.skills.filter((s) => s !== change.id) } : d))
  } else {
    if (change.board !== undefined) next.settings.board = change.board
    if (change.passPrice !== undefined) next.settings.passPrice = change.passPrice
    if (change.origin !== undefined) next.settings.origin = change.origin.trim() || 'Seattle, WA'
  }
  return next
}

/** 读出来、改好、写回去，中间有人改过就重来。 */
export async function updateLog(user: string, work: (log: SkiLog) => SkiLog): Promise<SkiLog> {
  const c = await redis()
  // WATCH 重试：两个页面同时改时不互相覆盖。
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await c.executeIsolated(async (db) => {
        await db.watch(key(user))
        try {
          const raw = await db.get(key(user))
          const log = raw ? SkiLog.parse(JSON.parse(raw)) : SkiLog.parse({})
          const next = work(log)
          if (next !== log) await db.multi().set(key(user), JSON.stringify(next)).exec()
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

// ---- 照片 ----
type AddPhoto = Extract<LogChange, { action: 'photo' }>
export async function addPhoto(user: string, op: AddPhoto): Promise<SkiLog> {
  const check = (log: SkiLog) => {
    const day = log.days.find((d) => d.date === op.date)
    if (!day) throw new SkiError('先把这天存好，再放照片。')
    if (day.photos?.some((p) => p.id === op.id)) return true
    if ((day.photos?.length ?? 0) >= MAX_PHOTOS) throw new SkiError(`一天最多放 ${MAX_PHOTOS} 张照片。`)
    if (log.days.reduce((n, d) => n + (d.photos?.length ?? 0), 0) >= MAX_ALL_PHOTOS) throw new SkiError(`滑雪照片已经存满 ${MAX_ALL_PHOTOS} 张，先删几张旧的。`)
    return false
  }
  const first = await getLog(user)
  if (check(first)) return first
  const photo = await savePhoto(user, op.image).catch((error) => {
    const why = error instanceof Error ? error.message : ''
    throw /^照片/.test(why) ? new SkiError(why + '，换一张试试。') : error
  })
  let used = false
  try {
    const log = await updateLog(user, (now) => {
      used = false
      if (check(now)) return now
      used = true
      return { ...now, days: now.days.map((d) => (d.date === op.date ? { ...d, photos: [...(d.photos ?? []), { id: op.id, photo }] } : d)) }
    })
    return log
  } catch (error) {
    used = false
    throw error
  } finally {
    if (!used) await deletePhoto(photo).catch(() => {})
  }
}

/** 删一张，或者删一整天的。先从日记里拿掉，再删文件：文件没删掉只是占一点地方，日记不会指着空照片。 */
export async function dropPhotos(user: string, date: string, id?: string): Promise<SkiLog> {
  const gone: NonNullable<SkiDay['photos']> = []
  const log = await updateLog(user, (now) => {
    gone.length = 0
    const day = now.days.find((d) => d.date === date)
    gone.push(...(day?.photos ?? []).filter((p) => !id || p.id === id))
    if (!gone.length) return now
    return { ...now, days: now.days.map((d) => (d === day ? { ...d, photos: d.photos!.filter((p) => !gone.includes(p)) } : d)) }
  })
  await Promise.all(gone.map((p) => deletePhoto(p.photo).catch((error) => console.error('Ski photo not deleted:', error))))
  return log
}

export async function openPhoto(user: string, date: string, id: string, etag?: string) {
  const found = (await getLog(user)).days.find((d) => d.date === date)?.photos?.find((p) => p.id === id)
  return found ? readPhoto(found.photo, etag) : null
}

/** 给页面的一份：照片换成只有本人能开的地址。 */
export const viewOf = <T extends SkiLog>(log: T) => ({ ...log, days: log.days.map((d) => (d.photos?.length ? { ...d, photos: d.photos.map((p) => ({ id: p.id, src: `/api/ski/photo/${d.date}/${p.id}` })) } : { ...d, photos: undefined })) })
