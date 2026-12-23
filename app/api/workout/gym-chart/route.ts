import { NextResponse } from 'next/server'
import { takeAiCall } from '@/shared/lib/aiLimit'
import { z } from 'zod'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { MAX_IMAGE_CHARS } from '@/features/workout/lib/constants'
import { readGymChart } from '@/features/workout/lib/gymChart'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const Body = z.object({
  image: z
    .string()
    .max(MAX_IMAGE_CHARS)
    .regex(/^data:image\/(jpeg|png|webp);base64,/),
})

// POST { image } -> { name, circuits }: a gym's colour table read from its grade chart.
export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = Body.safeParse(await request.json().catch(() => null))
    if (!body.success) return badRequest('图片太大，或者格式不对。')
    if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: 'AI 还没配置好（OPENAI_API_KEY），暂时用不了。' }, { status: 500 })
    await takeAiCall(user, 'gym-chart')
    try {
      return NextResponse.json(await readGymChart(body.data.image))
    } catch (error) {
      console.error('Gym chart read failed:', error)
      return NextResponse.json({ error: 'AI 没能读出这张难度表，可以手动加颜色。' }, { status: 502 })
    }
  })
}
