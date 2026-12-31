import { NextResponse } from 'next/server'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { DateString } from '@/features/workout/lib/schema'
import { climbStats, golfStats, gymStats, skiStats } from '@/features/workout/lib/stats'
import { getSettings, listEntries } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

// GET ?sport=gym|golf|climb|ski&from=&to=&today=&item=  (item = exercise or club)
export async function GET(request: Request) {
  return withUser(async (user) => {
    const url = new URL(request.url)
    const sport = url.searchParams.get('sport')
    const from = DateString.safeParse(url.searchParams.get('from'))
    const to = DateString.safeParse(url.searchParams.get('to'))
    const today = DateString.safeParse(url.searchParams.get('today'))
    if (!from.success || !to.success || !today.success) return badRequest('日期格式不对。')
    const item = url.searchParams.get('item') || null
    const [entries, settings] = await Promise.all([listEntries(user, from.data, to.data), getSettings(user)])
    if (sport === 'gym') return NextResponse.json(gymStats(entries, settings, item, today.data))
    if (sport === 'golf') return NextResponse.json(golfStats(entries, settings, item))
    if (sport === 'climb') return NextResponse.json(climbStats(entries, settings, today.data))
    if (sport === 'ski') return NextResponse.json(skiStats(entries, today.data))
    return badRequest('不认识这个运动。')
  })
}
