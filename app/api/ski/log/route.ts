import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { changeLog, getLog, LogChange } from '@/features/ski/lib/storage'
import { removeSkiWorkout, upsertSkiWorkout } from '@/features/ski/lib/workoutSync'

export const dynamic = 'force-dynamic'

// 滑雪日记和设置，按登录的 Google 账号分开存。
export async function GET() {
  return withUser(async (user) => NextResponse.json(await getLog(user)))
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const change = LogChange.parse(await request.json().catch(() => null))
    if (change.action === 'settings') return NextResponse.json(await changeLog(user, change))

    const existing = (await getLog(user)).days.find((d) => d.date === change.date)
    // 健身记录那边写不进去时，滑雪日记照样存，页面上提示一句。
    let workoutError: string | undefined
    if (change.action === 'add') {
      let workoutId = existing?.workoutId
      try {
        workoutId = await upsertSkiWorkout(user, change.date, existing?.workoutId, change.area ?? null, change.minutes ?? null, change.note ?? '')
      } catch (error) {
        console.error('Ski → workout sync failed:', error)
        workoutError = '健身记录那边没记上，可以稍后再存一次。'
      }
      const log = await changeLog(user, change, workoutId)
      return NextResponse.json({ ...log, workoutError })
    }
    try {
      await removeSkiWorkout(user, existing?.workoutId)
    } catch (error) {
      console.error('Ski → workout delete failed:', error)
      workoutError = '健身记录里那条没删掉，可以去健身记录里删。'
    }
    const log = await changeLog(user, change)
    return NextResponse.json({ ...log, workoutError })
  })
}
