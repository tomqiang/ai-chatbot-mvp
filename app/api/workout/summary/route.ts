import { NextResponse } from 'next/server'
import { takeAiCall } from '@/shared/lib/aiLimit'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { addDays, weekStart } from '@/features/workout/lib/dates'
import { DateString } from '@/features/workout/lib/schema'
import { getSettings, getSummary, listUpTo, saveSummary } from '@/features/workout/lib/storage'
import { buildFacts, writeSummary } from '@/features/workout/lib/summary'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// GET ?week=MONDAY  -> the saved summary of that week, written on first ask.
// POST ?week=MONDAY -> write it again (after changing that week's entries).
// A week with nothing logged gets no summary and no AI call.
async function handle(request: Request, refresh: boolean) {
  return withUser(async (user) => {
    const week = DateString.safeParse(new URL(request.url).searchParams.get('week'))
    if (!week.success || weekStart(week.data) !== week.data) return badRequest('周的日期不对。')
    const [all, settings] = await Promise.all([listUpTo(user, addDays(week.data, 6)), getSettings(user)])
    const { facts, count } = buildFacts(all, settings, week.data)
    if (!refresh) {
      const saved = await getSummary(user, week.data)
      // 记录条数变了（补记/删除）就重写，不拿旧小结顶着。
      if (saved && saved.entries === count) return NextResponse.json(saved)
    }
    if (count === 0) return NextResponse.json({ week: week.data, text: null, entries: 0, createdAt: null })
    await takeAiCall(user, 'summary')
    let text: string
    try {
      text = await writeSummary(facts)
    } catch (error) {
      console.error('Workout summary failed:', error)
      return NextResponse.json({ error: 'AI 小结没写出来，稍后再试。' }, { status: 502 })
    }
    const summary = { week: week.data, text, createdAt: new Date().toISOString(), entries: count }
    await saveSummary(user, summary)
    return NextResponse.json(summary)
  })
}

export async function GET(request: Request) {
  return handle(request, false)
}

export async function POST(request: Request) {
  return handle(request, true)
}
