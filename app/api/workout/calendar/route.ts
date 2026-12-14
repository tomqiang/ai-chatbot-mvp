import { NextResponse } from 'next/server'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { calendarDays } from '@/features/workout/lib/calendar'
import { DateString } from '@/features/workout/lib/schema'
import { listEntries } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

// GET ?from=&to=  -> which sports were done on each day, for the calendar.
export async function GET(request: Request) {
  return withUser(async (user) => {
    const url = new URL(request.url)
    const from = DateString.safeParse(url.searchParams.get('from'))
    const to = DateString.safeParse(url.searchParams.get('to'))
    if (!from.success || !to.success) return badRequest('日期格式不对。')
    return NextResponse.json({ days: calendarDays(await listEntries(user, from.data, to.data)) })
  })
}
