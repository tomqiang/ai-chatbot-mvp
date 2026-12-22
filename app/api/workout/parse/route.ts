import { NextResponse } from 'next/server'
import { takeAiCall } from '@/shared/lib/aiLimit'
import { z } from 'zod'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { MAX_IMAGE_CHARS, MAX_IMAGES, MAX_INPUT_CHARS, MAX_TOTAL_IMAGE_CHARS } from '@/features/workout/lib/constants'
import { parseWorkout } from '@/features/workout/lib/parse'
import { DateString } from '@/features/workout/lib/schema'
import { getSettings } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const Picture = z
  .string()
  .max(MAX_IMAGE_CHARS)
  .regex(/^data:image\/(jpeg|png|webp);base64,/)

const Body = z.object({
  text: z.string().max(MAX_INPUT_CHARS).default(''),
  images: z.array(Picture).max(MAX_IMAGES).default([]),
  // older pages send one picture
  image: Picture.nullable().default(null),
  today: DateString.optional(), // the user's own date
})

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = Body.safeParse(await request.json().catch(() => null))
    if (!body.success) return badRequest('输入太长，或者图片太大。')
    const { text } = body.data
    const images = body.data.images.length ? body.data.images : body.data.image ? [body.data.image] : []
    if (images.reduce((n, x) => n + x.length, 0) > MAX_TOTAL_IMAGE_CHARS) return badRequest('照片加起来太大了，少选几张试试。')
    if (!text.trim() && images.length === 0) return badRequest('先写点什么，或者传一张截图。')
    if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: 'OPENAI_API_KEY 没有设置。' }, { status: 500 })
    const settings = await getSettings(user)
    await takeAiCall(user, 'parse')
    try {
      const result = await parseWorkout(settings, text, images, body.data.today)
      return NextResponse.json(result)
    } catch (error) {
      console.error('Workout parse failed:', error)
      const detail = error instanceof Error ? error.message.slice(0, 200) : ''
      return NextResponse.json({ error: 'AI 没能整理好，可以手动填。', detail, manual: true }, { status: 502 })
    }
  })
}
