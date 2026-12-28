import { z } from 'zod'
import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'
import { DateString } from '@/features/workout/lib/schema'
import { localTime } from '@/features/adventure/journey'
import { isDiaryPhoto } from '@/features/adventure/photo'
import { AiLimitError } from '@/shared/lib/aiLimit'
import { diary, enroll, generate, saveMoment } from '@/features/adventure/store'

export const maxDuration = 60

const input = z
  .object({
    zone: z
      .string()
      .min(1)
      .max(80)
      .refine((zone) => {
        try {
          new Intl.DateTimeFormat('en', { timeZone: zone })
          return true
        } catch {
          return false
        }
      }),
    action: z.enum(['read', 'write', 'rewrite', 'night', 'moment']),
    date: DateString.optional(),
    moment: z.string().trim().max(1200).optional(),
    previous: z.string().max(1200).optional(),
    previousPhoto: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    photo: z.string().refine(isDiaryPhoto).nullable().optional(),
  })
  .strict()

export async function POST(request: Request) {
  const user = await getWorkoutUser()
  if (!user) return Response.json({ error: '请先登录。' }, { status: 401 })
  const owner = request.headers.get('x-workout-owner')
  if (owner && owner !== ownerKey(user)) {
    return Response.json({ error: '账号已切换，请刷新。', accountChanged: true }, { status: 409 })
  }
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return Response.json({ error: '请求格式不正确。' }, { status: 415 })
  }
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success && parsed.error.issues.some((issue) => issue.path[0] === 'photo')) {
    return Response.json({ error: '照片太大或格式不正确，请换一张。' }, { status: 400 })
  }
  if (!parsed.success || ((parsed.data.action === 'write' || parsed.data.action === 'rewrite') && !parsed.data.date)) {
    return Response.json({ error: '日期或时区不正确。' }, { status: 400 })
  }
  const { action, date, zone } = parsed.data
  const now = new Date()
  try {
    const profile = await enroll(user, zone, now)
    if (action === 'moment') {
      const { moment, previous } = parsed.data
      if (
        !owner ||
        !date ||
        moment === undefined ||
        previous === undefined ||
        date > localTime(now, profile.zone).today ||
        date < '1970-01-01' ||
        isNaN(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date
      )
        return Response.json({ error: '请检查日期或内容。' }, { status: 400 })
      const result = await saveMoment(user, date, {
        moment,
        previous,
        previousPhoto: parsed.data.previousPhoto,
        photo: parsed.data.photo,
      })
      if (result !== 1)
        return Response.json(
          { error: result === -1 ? '正在生成故事，请稍后再保存。' : '检测到其他设备的更新。点「刷新」看最新的，你刚写的还在，再保存一次就行。' },
          { status: 409 }
        )
    } else if (action !== 'read') {
      const state = await generate(user, profile, now, action === 'night' ? undefined : date, action === 'rewrite', action === 'night')
      if (state === 'busy') return Response.json({ error: '正在写这一章，请稍后刷新。' }, { status: 409 })
    }
    return Response.json(await diary(user, profile, now, date), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof AiLimitError) return Response.json({ error: error.message }, { status: 429 })
    return Response.json(
      {
        error:
          action === 'moment'
            ? '暂时无法保存随记，请稍后重试。'
            : action === 'read'
              ? '暂时读不到日记，请稍后重试。'
              : '这章暂时没写好，训练记录已保留，请稍后重试。',
      },
      { status: 503 }
    )
  }
}
