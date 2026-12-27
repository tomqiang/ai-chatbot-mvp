import { withSports } from '@/features/sports/lib/api'
import { addDays, daysBetween } from '@/features/sports/lib/dates'
import { goalViews, weekly } from '@/features/sports/lib/goals'
import { contextOf, loadAll, loadWeather } from '@/features/sports/lib/load'
import { planWeek } from '@/features/sports/lib/planner'
import { DateString } from '@/features/sports/lib/schema'

export const dynamic = 'force-dynamic'

// 七天的安排：排好的、空着的日子的建议、天气变了要不要调整。只读，建议不会自己变成计划。
export async function GET(request: Request) {
  return withSports(async (user) => {
    const all = await loadAll(user)
    const asked = DateString.safeParse(new URL(request.url).searchParams.get('from'))
    const from = asked.success && Math.abs(daysBetween(all.today, asked.data)) <= 60 ? asked.data : all.today
    const near = from <= addDays(all.today, 6) && addDays(from, 6) >= all.today
    const c = contextOf(all, near ? await loadWeather(all, contextOf(all).course, 6000) : undefined)
    return { ...planWeek(c, from), goals: weekly(goalViews(all.data.goals, all)), missing: all.missing }
  })
}
