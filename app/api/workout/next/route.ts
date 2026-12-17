import { NextResponse } from 'next/server'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { nextPlan } from '@/features/workout/lib/next'
import { DateString } from '@/features/workout/lib/schema'
import { getSettings, listUpTo } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

// GET ?exercise=卧推&today=YYYY-MM-DD -> the last session of that exercise and
// what to try next time, worked out in code.
export async function GET(request: Request) {
  return withUser(async (user) => {
    const url = new URL(request.url)
    const exercise = (url.searchParams.get('exercise') ?? '').trim()
    const today = DateString.safeParse(url.searchParams.get('today'))
    if (!exercise || exercise.length > 60) return badRequest('缺少动作名。')
    if (!today.success) return badRequest('日期格式不对。')
    // A resumed live session keeps the unit it started with.
    const unit = url.searchParams.get('unit')
    const [entries, settings] = await Promise.all([listUpTo(user, today.data), getSettings(user)])
    return NextResponse.json(nextPlan(entries, exercise, unit === 'kg' || unit === 'lb' ? unit : settings.weightUnit, today.data))
  })
}
