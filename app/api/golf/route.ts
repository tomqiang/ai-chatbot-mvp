import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { ownerKey } from '@/features/workout/lib/auth'
import { addDays, localDay } from '@/features/workout/lib/dates'
import { listUpTo } from '@/features/workout/lib/storage'
import { getLog } from '@/features/swing/lib/storage'
import { Change } from '@/features/golf/lib/schema'
import { catchUp, change, getRounds, getWant, loose, RoundError, view } from '@/features/golf/lib/storage'
import { lastSwing } from '@/features/golf/lib/swing'

export const dynamic = 'force-dynamic'

// 所有的日记、想去的球场、健身记录里还没写日记的场次，和最近一次挥杆。
export async function GET() {
  return withUser(async (user) => {
    const rounds = await catchUp(user, await getRounds(user))
    const [want, entries, swing] = await Promise.all([
      getWant(user),
      listUpTo(user, addDays(localDay(), 1)),
      // 挥杆那边读不出来时，日记照样能用
      getLog(user).then(lastSwing).catch(() => null),
    ])
    return NextResponse.json({ owner: ownerKey(user), rounds: rounds.map(view), want, loose: loose(rounds, entries).slice(0, 30), swing })
  })
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const op = Change.parse(await request.json().catch(() => null))
    try {
      const { round, ...rest } = await change(user, op)
      return NextResponse.json({ ...rest, round: round && view(round) })
    } catch (error) {
      if (error instanceof RoundError) return NextResponse.json({ error: error.message }, { status: 422 })
      throw error
    }
  })
}
