import { NextResponse } from 'next/server'
import { getConditions } from '@/features/ski/lib/conditions'
import { todayInSeattle } from '@/features/ski/lib/pass'

// 山口路况、天气预报、降雪。同一份数据最多用 5 分钟，过了就重新抓。
export const dynamic = 'force-dynamic'

export async function GET() {
  const data = await getConditions(todayInSeattle())
  return NextResponse.json(data, { headers: { 'Cache-Control': 'private, no-store' } })
}
