import { NextResponse } from 'next/server'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { DateString, SaveRequest } from '@/features/workout/lib/schema'
import { addEntries, learnExercises, listEntries, previousLoggedDay } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD  -> entries in that range, and the newest
// earlier day that has entries (for "load older" in the history page).
export async function GET(request: Request) {
  return withUser(async (user) => {
    const url = new URL(request.url)
    const from = DateString.safeParse(url.searchParams.get('from'))
    const to = DateString.safeParse(url.searchParams.get('to'))
    if (!from.success || !to.success) return badRequest('日期格式不对。')
    const [entries, older] = await Promise.all([listEntries(user, from.data, to.data), previousLoggedDay(user, from.data)])
    return NextResponse.json({ entries, older })
  })
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = SaveRequest.parse(await request.json().catch(() => null))
    await learnExercises(user, body.newExercises, body.aliases)
    const entries = await addEntries(user, body.date, body.raw, body.source, body.entries)
    return NextResponse.json({ entries })
  })
}
