import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { getScores, NewScore, saveScore } from '@/features/maze/lib/storage'

export const dynamic = 'force-dynamic'

// 双人迷宫每一关的最好成绩，按登录的 Google 账号分开存。
export async function GET() {
  return withUser(async (user) => NextResponse.json({ scores: await getScores(user) }))
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    await saveScore(user, NewScore.parse(await request.json().catch(() => null)))
    return NextResponse.json({ ok: true })
  })
}
