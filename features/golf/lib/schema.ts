import { z } from 'zod'
import { DateString } from '@/shared/lib/dateString'
import { MAX_PHOTO_CHARS } from '@/features/workout/lib/constants'

export const MAX_ROUNDS = 1000
export const MAX_PHOTOS = 4 // 一场最多几张
export const MAX_ALL_PHOTOS = 400 // 照片和健身、素材库共用一个免费额度，全部加起来封顶

const text = (max: number) => z.string().trim().max(max).default('')

export const Hole = z.object({
  hole: z.number().int().min(1).max(18),
  par: z.number().int().min(3).max(6),
  score: z.number().int().min(1).max(20).nullable().default(null),
  putts: z.number().int().min(0).max(10).nullable().default(null),
  fairway: z.boolean().nullable().default(null),
  penalty: z.number().int().min(0).max(10).default(0),
  note: z.string().trim().max(120).optional(), // 这一洞记一句
})
export type Hole = z.infer<typeof Hole>

export const Tee = z.object({
  name: z.string().trim().min(1).max(30),
  yards: z.number().int().min(100).max(9000).nullable().default(null),
  rating: z.number().min(20).max(90).nullable().default(null),
  slope: z.number().int().min(55).max(155).nullable().default(null),
})

// 页面能填的部分
export const RoundInput = z.object({
  id: z.string().uuid(),
  course: z.string().max(40).nullable(), // 球场表里的 id；表里没有的球场是 null，只有名字
  name: z.string().trim().min(1).max(80),
  date: DateString,
  holes: z.union([z.literal(9), z.literal(18)]).nullable().default(null),
  score: z.number().int().min(9).max(300).nullable().default(null),
  minutes: z.number().int().min(10).max(900).nullable().default(null),
  good: text(300),
  note: text(1000),
  next: text(200),
  nextDone: z.boolean().optional(), // 「下次记住」已经做到了，不再提醒
  mates: text(80),
  again: z.enum(['yes', 'ok', 'no']).nullable().default(null),
  moments: z.array(z.enum(['birdie', 'eagle', 'ace'])).max(3).default([]),
  tee: Tee.nullable().default(null),
  card: z
    .array(Hole)
    .max(18)
    .refine((list) => new Set(list.map((h) => h.hole)).size === list.length, '记分卡里有重复的洞')
    .default([]),
  toWorkout: z.boolean().default(true),
  toDiary: z.boolean().default(false),
})
export type RoundInput = z.infer<typeof RoundInput>

export const DayWeather = z.object({
  code: z.number(),
  hi: z.number(),
  lo: z.number(),
  rain: z.number(),
  wind: z.number(),
})
export type DayWeather = z.infer<typeof DayWeather>

// 上次写进健身记录的样子：只有日记这边改过的才覆盖过去，健身那边自己补的留着。
export const Wrote = z.object({
  date: DateString,
  score: z.number().nullable(),
  holes: z.union([z.literal(9), z.literal(18)]).nullable(),
  course: z.string(),
  minutes: z.number().nullable(),
})
export type Wrote = z.infer<typeof Wrote>

export const Link = z.object({
  key: z.string().uuid(),
  entry: z.string().nullable(),
  adopted: z.boolean().default(false), // 健身那边本来就有，不是日记建的
  gone: z.boolean().default(false), // 在健身那边被删了，不再重建
  wrote: Wrote.nullable().default(null),
})
export type Link = z.infer<typeof Link>

export const Round = RoundInput.extend({
  createdAt: z.string(),
  updatedAt: z.string(),
  weather: DayWeather.nullable().default(null),
  photos: z.array(z.object({ id: z.string().uuid(), photo: z.object({ url: z.string(), pathname: z.string() }) })).default([]),
  log: Link.nullable().default(null),
  owed: z.boolean().default(false), // 欠健身记录一次更新
  diary: z.enum(['no', 'owed', 'done']).default('no'),
})
export type Round = z.infer<typeof Round>

const jpeg = (max: number) => z.string().max(max).regex(/^data:image\/jpeg;base64,/, '照片格式不对')

export const Change = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('save'),
    create: z.boolean(),
    round: RoundInput,
    adopt: z.string().max(60).nullable().default(null), // 接到健身记录里已有的那一条
    thumb: jpeg(224_000).nullable().default(null), // 放进布布和一二的日记的小图
  }),
  z.object({ action: z.literal('remove'), id: z.string().uuid() }),
  z.object({ action: z.literal('photo'), round: z.string().uuid(), id: z.string().uuid(), image: jpeg(MAX_PHOTO_CHARS) }),
  z.object({ action: z.literal('dropPhoto'), round: z.string().uuid(), id: z.string().uuid() }),
  z.object({ action: z.literal('reminder'), round: z.string().uuid(), done: z.boolean() }),
  z.object({ action: z.literal('want'), course: z.string().max(40), on: z.boolean() }),
])
export type Change = z.infer<typeof Change>

// 给页面看的：去掉内部关联，照片换成要登录才能读的地址。
export type RoundView = Omit<Round, 'log' | 'owed' | 'diary' | 'photos'> & {
  photos: { id: string; src: string }[]
  workout: 'in' | 'gone' | 'late' | 'off'
}
