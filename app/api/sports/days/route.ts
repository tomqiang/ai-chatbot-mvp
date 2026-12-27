import { withSports } from '@/features/sports/lib/api'
import { addDays } from '@/features/sports/lib/dates'
import { contextOf, loadAll, loadWeather } from '@/features/sports/lib/load'
import { versus } from '@/features/sports/lib/versus'

export const dynamic = 'force-dynamic'

// 接下来七天，每天滑雪和打球摆在一起比。只读，不写。
export async function GET() {
  return withSports(async (user) => {
    const all = await loadAll(user)
    const c = contextOf(all, await loadWeather(all, contextOf(all).course, 6000))
    return { today: all.today, days: Array.from({ length: 7 }, (_, i) => versus(c, addDays(all.today, i))), missing: all.missing }
  })
}
