import { NextResponse } from 'next/server'
import { z } from 'zod'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { MAX_IMAGE_CHARS, MAX_INPUT_CHARS } from '@/features/workout/lib/constants'
import { parseWorkout } from '@/features/workout/lib/parse'
import { getSettings } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const Body = z.object({
  text: z.string().max(MAX_INPUT_CHARS).default(''),
  image: z
    .string()
    .max(MAX_IMAGE_CHARS)
    .regex(/^data:image\/(jpeg|png|webp);base64,/)
    .nullable()
    .default(null),
})

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = Body.safeParse(await request.json().catch(() => null))
    if (!body.success) return badRequest('输入太长，或者图片太大。')
    const { text, image } = body.data
    if (!text.trim() && !image) return badRequest('先写点什么，或者传一张截图。')
    if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: 'OPENAI_API_KEY 没有设置。' }, { status: 500 })
    const settings = await getSettings(user)
    try {
      const result = await parseWorkout(settings, text, image)
      return NextResponse.json(result)
    } catch (error) {
      console.error('Workout parse failed:', error)
      const detail = error instanceof Error ? error.message.slice(0, 200) : ''
      return NextResponse.json({ error: 'AI 没能整理好，可以手动填。', detail, manual: true }, { status: 502 })
    }
  })
}
