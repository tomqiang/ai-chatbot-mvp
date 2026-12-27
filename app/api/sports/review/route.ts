import { aiReady, factsKey } from '@/features/sports/lib/aiReview'
import { withSports } from '@/features/sports/lib/api'
import { weekStart } from '@/features/sports/lib/dates'
import { loadAll } from '@/features/sports/lib/load'
import { DateString } from '@/features/sports/lib/schema'
import { compact, weekReview } from '@/features/sports/lib/weekReview'

export const dynamic = 'force-dynamic'

// 一周复盘，全从记录里算。AI 写过的只带回来，不在这里调。
export async function GET(request: Request) {
  return withSports(async (user) => {
    const all = await loadAll(user)
    const asked = DateString.safeParse(new URL(request.url).searchParams.get('week'))
    const week = weekStart(asked.success && asked.data <= all.today ? asked.data : all.today)
    const review = weekReview(all, week)
    const note = all.data.notes[week] ?? null
    return { today: all.today, review, ai: { ready: aiReady(), text: note?.text ?? null, stale: !!note && note.key !== factsKey(compact(all, review)) }, missing: all.missing }
  })
}
