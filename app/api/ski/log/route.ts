import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { applyLogChange, getLog, LogChange, updateLog } from '@/features/ski/lib/storage'
import { relink, settle } from '@/features/ski/lib/workoutSync'

export const dynamic = 'force-dynamic'

// 滑雪日记和设置，按登录的 Google 账号分开存。
export async function GET() {
  return withUser(async (user) => NextResponse.json(await getLog(user)))
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const change = LogChange.parse(await request.json().catch(() => null))
    const syncId = randomUUID()
    // 先把滑雪日记存好，再写健身记录。那边写不进去也不丢，记着下次再补。
    const log = await updateLog(user, (old) => (change.action === 'sync' ? old : change.action === 'relink' ? relink(old, change.date, syncId) : applyLogChange(old, change, syncId)))
    return NextResponse.json(change.action === 'settings' ? log : await settle(user, log))
  })
}
