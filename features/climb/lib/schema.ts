import { z } from 'zod'
import { ANGLES, GRADES, MAX_PHOTO_CHARS } from '@/features/workout/lib/constants'
import { DateString } from '@/features/workout/lib/schema'
import { WHYS } from './plan'

// 磕线：一条难线，一张墙面照片，按顺序标好的手点，和每一次尝试。

export { WHYS, whyName, type Why } from './plan'
const WhyId = z.enum(WHYS.map((w) => w.id) as [import('./plan').Why, ...import('./plan').Why[]])

const Id = z.string().regex(/^[A-Za-z0-9-]{4,40}$/)

// 位置按照片宽高的比例存（0 到 1），所以换设备也对得上。
export const Hold = z.object({ id: Id, x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
export type Hold = z.infer<typeof Hold>

// 一次尝试。岩点用 id 记，之后补点、删点也不会错位。
export const Try = z
  .object({
    id: Id,
    day: DateString, // 用户当地的日期
    at: z.string().datetime(),
    from: Id.nullable(), // 从哪一步起步；null = 从头
    to: Id.nullable(), // 练到哪一步；null = 到顶
    fell: Id.nullable(), // 去够哪个点时掉的；null = 过了
    why: WhyId.nullable(),
  })
  .superRefine((item, ctx) => {
    // 掉了才有原因，过了就没有。不然统计里会出现「完成了但因为脚掉了」。
    if ((item.fell === null) !== (item.why === null))
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '掉在哪一步和为什么掉要一起记' })
  })
export type Try = z.infer<typeof Try>

export const LineInput = z.object({
  name: z.string().trim().min(1, '给这条线起个名字').max(48),
  gym: z.string().trim().max(60).nullable(), // null = 常去的馆
  color: z.string().trim().max(12).nullable(),
  grade: z.enum(GRADES).nullable(),
  angle: z.enum(ANGLES).nullable(),
  note: z.string().trim().max(300).default(''),
  w: z.number().int().min(1).max(4000),
  h: z.number().int().min(1).max(4000),
  holds: z
    .array(Hold)
    .min(3, '至少点 3 个手点')
    .max(40)
    .refine((list) => new Set(list.map((x) => x.id)).size === list.length, '岩点重复'),
})
export type LineInput = z.infer<typeof LineInput>

export const Line = LineInput.extend({
  id: z.string().uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),
  gone: z.boolean().default(false), // 馆里拆线了
  photo: z.object({ url: z.string(), pathname: z.string() }).nullable().default(null),
  tries: z.array(Try).default([]),
  // 每一天在健身记录里对应的那一条。key 让重试不会存成两条。
  log: z.record(z.object({ key: z.string().uuid(), entry: z.string().nullable() })).default({}),
  // 还没存进健身记录的日子，下次改动时补上。
  owed: z.array(DateString).default([]),
})
export type Line = z.infer<typeof Line>

// 发给页面的样子：照片地址不外露，只说有没有。
export type LineView = Omit<Line, 'photo' | 'log' | 'owed'> & { photo: string | null }

const Photo = z
  .string()
  .max(MAX_PHOTO_CHARS)
  .regex(/^data:image\/jpeg;base64,/)
  .optional()

export const Change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), id: z.string().uuid(), line: LineInput, photo: Photo }),
  z.object({ action: z.literal('edit'), id: z.string().uuid(), line: LineInput, photo: Photo }),
  z.object({ action: z.literal('try'), id: z.string().uuid(), item: Try }),
  z.object({ action: z.literal('untry'), id: z.string().uuid(), item: Id }),
  z.object({ action: z.literal('gone'), id: z.string().uuid(), gone: z.boolean() }),
  z.object({ action: z.literal('remove'), id: z.string().uuid() }),
])
export type Change = z.infer<typeof Change>

export const MAX_TRIES = 1000
// 每条线一张墙面照片进共享的 Blob 免费额度。没有上限的话，建很多条带照片的
// 线就能把整个存储填满，连健身照片一起被锁。200 条够用很多年。
export const MAX_LINES = 200
