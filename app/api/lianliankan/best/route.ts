import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { getBests, NewResult, recordResult } from '@/features/lianliankan/lib/storage'

export const dynamic = 'force-dynamic'

// 连连看每个难度的最好成绩，按登录的 Google 账号分开存。
export async function GET() {
  return withUser(async (user) => NextResponse.json({ bests: await getBests(user) }))
}

// 消完一局后发来成绩；比原来的好才会存。
export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = NewResult.parse(await request.json().catch(() => null))
    return NextResponse.json(await recordResult(user, body))
  })
}
