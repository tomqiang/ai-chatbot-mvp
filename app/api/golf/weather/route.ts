import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { findCourse } from '@/features/golf/lib/courses'
import { week, weekend } from '@/features/golf/lib/weather'

export const dynamic = 'force-dynamic'

// ?course=球场 id：那里一周的天气。不带参数：这个周末打球还是滑雪。
export async function GET(request: Request) {
  return withUser(async () => {
    const id = new URL(request.url).searchParams.get('course')
    const spot = id ? findCourse(id) : null
    if (id && !spot) return NextResponse.json({ error: '没有这个球场。' }, { status: 404 })
    try {
      return NextResponse.json(spot ? { days: (await week(spot)).slice(0, 7) } : { weekend: await weekend() })
    } catch (error) {
      console.error('Golf weather failed:', error)
      return NextResponse.json({ error: '天气暂时拿不到。' }, { status: 503 })
    }
  })
}
