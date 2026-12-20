import { NextResponse } from 'next/server'
import { getConditions } from '@/features/ski/lib/conditions'
import { todayInSeattle } from '@/features/ski/lib/pass'

// 山口路况、天气预报、降雪。数据源本身每 10 分钟才抓一次。
export const dynamic = 'force-dynamic'

export async function GET() {
  const data = await getConditions(todayInSeattle())
  return NextResponse.json(data, { headers: { 'Cache-Control': 'private, max-age=120' } })
}
