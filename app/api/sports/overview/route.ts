import { withSports } from '@/features/sports/lib/api'
import { contextOf, loadAll, loadWeather, overview } from '@/features/sports/lib/load'

export const dynamic = 'force-dynamic'

// 运动教练首页要的一份：今天的建议、这周、最近进步。只读，不写。
export async function GET() {
  return withSports(async (user) => {
    const all = await loadAll(user)
    return overview(all, await loadWeather(all, contextOf(all).course, 6000))
  })
}
