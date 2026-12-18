import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { getVocabStats } from '@/features/japanese/lib/storage'

export const dynamic = 'force-dynamic'

// 学习数据页用：每天新学、复习、忘记、标熟知的次数。?tz= 是浏览器的时区偏移（分钟）。
export async function GET(request: Request) {
  return withUser(async (user) => {
    const tz = Number(new URL(request.url).searchParams.get('tz') ?? 0)
    const safe = Number.isFinite(tz) && Math.abs(tz) <= 14 * 60 ? Math.round(tz) : 0
    return NextResponse.json({ days: await getVocabStats(user, safe) })
  })
}
