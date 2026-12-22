import { NextRequest, NextResponse } from 'next/server'
import { APPS, type AppId } from '@/shared/apps'
import { recordAppOpen } from '@/shared/lib/aiUsage'
import { getWorkoutUser } from '@/features/workout/lib/auth'

export const dynamic = 'force-dynamic'

// 记录「这个账号打开了某个 app」，给应用总览显示最后使用时间和打开次数。
// 只记自己账号的数据；appId 必须是已知 app。
export async function POST(request: NextRequest) {
  const user = await getWorkoutUser()
  if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 })

  let appId: unknown
  try {
    appId = (await request.json())?.appId
  } catch {
    return NextResponse.json({ error: '请求格式不对。' }, { status: 400 })
  }
  if (typeof appId !== 'string' || !APPS.some((app) => app.id === appId)) {
    return NextResponse.json({ error: '不认识这个应用。' }, { status: 400 })
  }

  try {
    await recordAppOpen(user, appId as AppId)
  } catch (error) {
    // 记不上也不该让用户看到错误：总览少一条记录而已。
    console.error('记录 app 打开失败:', error)
    return NextResponse.json({ ok: false }, { status: 200 })
  }
  return NextResponse.json({ ok: true })
}
