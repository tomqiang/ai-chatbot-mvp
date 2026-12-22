import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { changeLog, getLog, LogChange } from '@/features/swing/lib/storage'

export const dynamic = 'force-dynamic'

// 挥杆数据，按登录的 Google 账号分开存。视频不会到这里来。
export async function GET() {
  return withUser(async (user) => NextResponse.json(await getLog(user)))
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const change = LogChange.parse(await request.json().catch(() => null))
    return NextResponse.json(await changeLog(user, change))
  })
}
