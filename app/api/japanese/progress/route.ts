import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { getProgress, Progress, saveProgress } from '@/features/japanese/lib/storage'

export const dynamic = 'force-dynamic'

// 动漫日语的学习进度，和健身记录一样按登录的 Google 账号分开存。
export async function GET() {
  return withUser(async (user) => NextResponse.json(await getProgress(user)))
}

export async function PUT(request: Request) {
  return withUser(async (user) => {
    const body = Progress.parse(await request.json().catch(() => null))
    return NextResponse.json(await saveProgress(user, body))
  })
}
