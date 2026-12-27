import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { SportsError, StaleError } from './storage'

/** 登录、账号切换和出错的说法都跟健身记录一样，另外认得教练自己的两种错。 */
export function withSports(work: (user: string) => Promise<unknown>): Promise<Response> {
  return withUser(async (user) => {
    try {
      const result = await work(user)
      return result instanceof Response ? result : NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch (error) {
      if (error instanceof StaleError) return NextResponse.json({ error: error.message, stale: true }, { status: 409 })
      if (error instanceof SportsError) return NextResponse.json({ error: error.message }, { status: 422 })
      throw error
    }
  })
}
