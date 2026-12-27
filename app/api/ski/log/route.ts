import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { addPhoto, applyLogChange, dropPhotos, getLog, isEdit, LogChange, SkiError, updateLog, viewOf } from '@/features/ski/lib/storage'
import { relink, settle } from '@/features/ski/lib/workoutSync'

export const dynamic = 'force-dynamic'

// 滑雪日记、技能和设置，按登录的 Google 账号分开存。
export async function GET() {
  return withUser(async (user) => NextResponse.json(viewOf(await getLog(user))))
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const change = LogChange.parse(await request.json().catch(() => null))
    try {
      if (change.action === 'photo') return NextResponse.json(viewOf(await addPhoto(user, change)))
      if (change.action === 'drop-photo') return NextResponse.json(viewOf(await dropPhotos(user, change.date, change.id)))
      if (change.action === 'remove') await dropPhotos(user, change.date)
      const syncId = randomUUID()
      // 先把滑雪日记存好，再写健身记录。那边写不进去也不丢，记着下次再补。
      const log = await updateLog(user, (old) => (isEdit(change) ? applyLogChange(old, change, syncId) : change.action === 'relink' ? relink(old, change.date, syncId) : old))
      const touches = change.action === 'add' || change.action === 'remove' || change.action === 'sync' || change.action === 'relink'
      return NextResponse.json(viewOf(touches ? await settle(user, log) : log))
    } catch (error) {
      if (error instanceof SkiError) return NextResponse.json({ error: error.message }, { status: 422 })
      throw error
    }
  })
}
