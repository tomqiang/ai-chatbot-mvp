import { withSports } from '@/features/sports/lib/api'
import { contextOf, loadAll } from '@/features/sports/lib/load'

export const dynamic = 'force-dynamic'

// 滑雪页要的：排好的滑雪、雪季目标、身体怎么样。
export async function GET() {
  return withSports(async (user) => {
    const all = await loadAll(user)
    const { ski } = all.data.profile
    return {
      today: all.today,
      plans: all.plans.filter((p) => p.kind === 'ski' && p.date >= all.today && (p.status === 'planned' || p.status === 'in_progress')),
      goal: { days: ski.goalDays, text: ski.goal },
      minutes: ski.minutes,
      area: ski.areas[0] ?? null,
      body: contextOf(all).body.notes,
    }
  })
}
