import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { GameEvent, getStats, recordEvent } from '@/features/animal-bomb-party/lib/storage'

export const dynamic = 'force-dynamic'

// 动物爆爆派对的战绩，按登录的 Google 账号分开存，换电脑或浏览器也在。
export async function GET() {
  return withUser(async (user) => NextResponse.json({ stats: await getStats(user) }))
}

// 游戏在一场远征或对战结束时发来结果。
export async function POST(request: Request) {
  return withUser(async (user) => {
    const event = GameEvent.parse(await request.json().catch(() => null))
    return NextResponse.json({ stats: await recordEvent(user, event) })
  })
}
