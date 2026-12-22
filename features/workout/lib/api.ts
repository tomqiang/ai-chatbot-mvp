import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { ZodError } from 'zod'
import { describeRedisError } from '@/shared/lib/redisErrors'
import { AiLimitError } from '@/shared/lib/aiLimit'
import { getWorkoutUser, ownerKey } from './auth'

// Shared wrapper for the workout API routes: checks sign-in and turns errors
// into short messages the page can show.
export async function withUser(handler: (user: string) => Promise<Response>): Promise<Response> {
  try {
    const user = await getWorkoutUser()
    if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 })
    // An old tab may still contain a draft after sign-in changes in another tab.
    // Never use the client hint to choose an account.
    const expected = headers().get('x-workout-owner')
    if (expected && expected !== ownerKey(user)) {
      return NextResponse.json({ error: '账号已切换，正在重新加载。', accountChanged: true }, { status: 409 })
    }
    return await handler(user)
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: '数据格式不对：' + error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('；') }, { status: 400 })
    }
    if (error instanceof AiLimitError) return NextResponse.json({ error: error.message }, { status: 429 })
    console.error('Workout API error:', error)
    const message = error instanceof Error ? error.message : String(error)
    const safe = /redis/i.test(message) ? describeRedisError(error) : message
    return NextResponse.json({ error: safe.slice(0, 300) }, { status: 500 })
  }
}

export function badRequest(message: string): Response {
  return NextResponse.json({ error: message }, { status: 400 })
}
