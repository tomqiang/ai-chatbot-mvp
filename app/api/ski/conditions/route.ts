import { NextResponse } from 'next/server'
import { getConditions } from '@/features/ski/lib/conditions'
import { todayInSeattle } from '@/features/ski/lib/pass'
import { getWorkoutUser } from '@/features/workout/lib/auth'

// 山口路况、天气预报、降雪。同一份数据最多用 5 分钟，过了就重新抓。
export const dynamic = 'force-dynamic'

export async function GET() {
  // 数据是公开的，但不给未登录的人当免费代理用；也不只靠 middleware。
  const user = await getWorkoutUser()
  if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 })
  const data = await getConditions(todayInSeattle())
  return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } })
}
