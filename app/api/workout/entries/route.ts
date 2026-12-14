import { NextResponse } from 'next/server'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { findRecords, pickRecords } from '@/features/workout/lib/records'
import { DateString, SaveRequest } from '@/features/workout/lib/schema'
import { addEntries, getSettings, learnExercises, listUpTo, previousLoggedDay } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD  -> entries in that range, the records
// they set, and the newest earlier day that has entries (for "load older").
export async function GET(request: Request) {
  return withUser(async (user) => {
    const url = new URL(request.url)
    const from = DateString.safeParse(url.searchParams.get('from'))
    const to = DateString.safeParse(url.searchParams.get('to'))
    if (!from.success || !to.success) return badRequest('日期格式不对。')
    const [all, older, settings] = await Promise.all([listUpTo(user, to.data), previousLoggedDay(user, from.data), getSettings(user)])
    const entries = all.filter((e) => e.date >= from.data)
    const records = pickRecords(findRecords(all, settings), entries.map((e) => e.id))
    return NextResponse.json({ entries, older, records })
  })
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = SaveRequest.parse(await request.json().catch(() => null))
    await learnExercises(user, body.newExercises, body.aliases)
    const entries = await addEntries(user, body.date, body.raw, body.source, body.entries)
    const [all, settings] = await Promise.all([listUpTo(user, body.date), getSettings(user)])
    const records = pickRecords(findRecords(all, settings), entries.map((e) => e.id))
    return NextResponse.json({ entries, records })
  })
}
