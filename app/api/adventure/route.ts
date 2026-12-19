import { z } from 'zod'
import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'
import { DateString } from '@/features/workout/lib/schema'
import { diary, enroll, generate } from '@/features/adventure/store'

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
    action: z.enum(['read', 'write', 'night']),
    date: DateString.optional(),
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
  if (!parsed.success || (parsed.data.action === 'write' && !parsed.data.date)) {
    return Response.json({ error: '日期或时区不正确。' }, { status: 400 })
  }
  const { action, date, zone } = parsed.data
  const now = new Date()
  try {
    const profile = await enroll(user, zone, now)
    if (action !== 'read') {
      const state = await generate(user, profile, now, action === 'write' ? date : undefined)
      if (state === 'busy') return Response.json({ error: '正在写这一章，请稍后刷新。' }, { status: 409 })
    }
    return Response.json(await diary(user, profile, now, date), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return Response.json(
      { error: action === 'read' ? '暂时读不到日记，请稍后重试。' : '这章暂时没写好，训练记录已保留，请稍后重试。' },
      { status: 503 }
    )
  }
}
