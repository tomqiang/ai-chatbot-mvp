import { z } from 'zod'
import { NextResponse } from 'next/server'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { DateString } from '@/features/workout/lib/schema'
import { changeItem, library, getSettings, getGoals, listUpTo } from '@/features/workout/lib/storage'
import { Routine, Measurement, awards, projects, dashboard, recentGym, routineFrom } from '@/features/workout/lib/training'
import { findRecords } from '@/features/workout/lib/records'

export const dynamic = 'force-dynamic'
const kind = z.enum(['routines', 'measurements'])
export function GET(request: Request) {
  return withUser(async (user) => {
    const params = new URL(request.url).searchParams
    const view = params.get('view')
    if (view === 'routines' || view === 'measurements') return NextResponse.json(await library(user, view))
    const today = DateString.parse(params.get('today'))
    const [entries, settings] = await Promise.all([listUpTo(user, today), getSettings(user)])
    if (view === 'all') return NextResponse.json({ entries, records: findRecords(entries, settings) })
    if (view === 'projects') return NextResponse.json(projects(entries, settings))
    if (view === 'last') {
      const last = recentGym(entries)
      return NextResponse.json({ date: last[0]?.date, moves: routineFrom(last, settings.weightUnit), unit: settings.weightUnit })
    }
    const goals = await getGoals(user)
    if (view === 'dashboard') return NextResponse.json(dashboard(entries, goals, settings, today))
    if (view === 'awards') return NextResponse.json(awards(entries, findRecords(entries, settings), goals))
    return badRequest('没有这个页面')
  })
}

export function POST(request: Request) {
  return withUser(async (user) => {
    const body = z.object({ kind, value: z.unknown(), remove: z.string().optional() }).parse(await request.json().catch(() => null))
    if (body.remove) {
      const id = (body.kind === 'routines' ? z.string().uuid() : DateString).parse(body.remove)
      return NextResponse.json(await changeItem(user, body.kind, id))
    }
    const item = body.kind === 'routines' ? Routine.parse(body.value) : Measurement.parse(body.value)
    return NextResponse.json(await changeItem(user, body.kind, 'id' in item ? item.id : item.date, item))
  })
}
