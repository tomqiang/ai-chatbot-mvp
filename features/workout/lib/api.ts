import { NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { describeRedisError } from '@/shared/lib/redisErrors'
import { getWorkoutUser } from './auth'

// Shared wrapper for the workout API routes: checks sign-in and turns errors
// into short messages the page can show.
export async function withUser(handler: (user: string) => Promise<Response>): Promise<Response> {
  try {
    const user = await getWorkoutUser()
    if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 })
    return await handler(user)
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: '数据格式不对：' + error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('；') }, { status: 400 })
    }
    console.error('Workout API error:', error)
    const message = error instanceof Error ? error.message : String(error)
    const safe = /redis/i.test(message) ? describeRedisError(error) : message
    return NextResponse.json({ error: safe.slice(0, 300) }, { status: 500 })
  }
}

export function badRequest(message: string): Response {
  return NextResponse.json({ error: message }, { status: 400 })
}
